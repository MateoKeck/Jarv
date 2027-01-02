#include "../src/Terminal.h"
#include <assert.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <sys/wait.h>
#include <unistd.h>

static const char text[] = "--argument\n$(not-a-command) '$HOME'";
static char *const envp[] = {"TERM=xterm-256color", NULL};

// The test process doubles as a harmless stand-in for the two agent CLIs.
static int echo_arguments(int argc, char *argv[]) {
    struct winsize ws;
    assert(isatty(0) && isatty(1) && isatty(2));
    assert(ioctl(0, TIOCGWINSZ, &ws) == 0 && ws.ws_row == 24 && ws.ws_col == 80);
    assert(strcmp(getenv("TERM"), "xterm-256color") == 0);
    if (strcmp(argv[1], "--sandbox") == 0) {
        assert(argc == 7);
        assert(strcmp(argv[3], "--ask-for-approval") == 0 && strcmp(argv[4], "on-request") == 0);
    } else {
        assert(strcmp(argv[1], "--permission-mode") == 0 && argc == 5);
    }
    assert(strcmp(argv[argc-2], "--") == 0);
    const char *prompt = argv[argc-1];
    int pipeline = !strcmp(prompt, "pipeline");
    int foreground = pipeline || !strcmp(prompt, "foreground");
    if (foreground || !strcmp(prompt, "ignore") || !strcmp(prompt, "normal")) {
        pid_t worker = fork();
        assert(worker >= 0);
        alarm(12);
        if (worker == 0) {
            signal(SIGHUP, !strcmp(prompt, "normal") ? SIG_DFL : SIG_IGN);
            if (foreground) {
                signal(SIGTTOU, SIG_IGN);
                assert(setpgid(0, 0) == 0);
                assert(tcsetpgrp(STDIN_FILENO, getpgrp()) == 0);
            }
            if (pipeline) {
                // Leave a member in this group after its leader exits.
                pid_t survivor = fork();
                assert(survivor >= 0);
                if (survivor > 0) _exit(0);
                alarm(12);
                for (;;) pause();
            }
        } else if (pipeline) {
            int state = -1;
            assert(waitpid(worker, &state, 0) == worker);
            assert(WIFEXITED(state) && WEXITSTATUS(state) == 0);
            assert(tcgetpgrp(STDIN_FILENO) == worker);
            assert(kill(-worker, 0) == 0);
            signal(SIGTTOU, SIG_IGN);
        }
        // For a pipeline, tell the test to stop only once the leader is reaped.
        if (worker == 0 || pipeline) {
            puts("worker ready");
            fflush(stdout);
        }
        for (;;) pause();
    }
    assert(strcmp(prompt, text) == 0);
    printf("ready %s\n", argv[2]);
    fflush(stdout);
    char line[128];
    assert(fgets(line, sizeof line, stdin) && strcmp(line, "go\n") == 0);
    assert(ioctl(0, TIOCGWINSZ, &ws) == 0 && ws.ws_row == 17 && ws.ws_col == 43);
    printf("received input\n");
    fflush(stdout);
    return 0;
}

static void wait_readable(int fd) {
    assert(fd >= 0 && fd < FD_SETSIZE);
    fd_set set;
    FD_ZERO(&set);
    FD_SET(fd, &set);
    struct timeval timeout = {5, 0};
    assert(select(fd + 1, &set, NULL, NULL, &timeout) > 0);
}

static void expect(int fd, const char *needle) {
    char buffer[8192] = {0};
    size_t used = 0;
    for (;;) {
        const char *match = strstr(buffer, needle);
        if (match && strchr(match, '\n')) return;
        wait_readable(fd);
        ssize_t n = read(fd, buffer + used, sizeof(buffer) - used - 1);
        if (n < 0 && (errno == EINTR || errno == EAGAIN)) continue;
        assert(n > 0);
        used += (size_t)n;
    }
}

// A desktop timer or a busy renderer may read long after the CLI writes.
// Also exercise quitting while that final output is still unread.
static void delayed_reader(int quitting) {
    int fd, status = -1;
    int pid = jarv_spawn("claude", "/bin/echo", "/", 0, 0, "last_line", envp, 24, 80, &fd);
    assert(pid > 1);
    JarvChild child = {.pid = pid, .master = fd};
    alarm(12); // Bound the blocking wait in case tty shutdown regresses.
    wait_readable(fd);
    usleep(120000);
    int done = jarv_reap(&child, &status, 0);
    assert(done >= 0);
    if (quitting) {
        jarv_stop(&child);
        while (!jarv_finish_stop(&child)) usleep(10000);
        close(fd);
    } else {
        expect(fd, "--permission-mode plan -- last_line");
    }
    if (!done) assert(jarv_reap(&child, &status, 1) == 1);
    if (!quitting) {
        assert(status == 0);
        close(fd);
    }
    assert(child.pid == 0);
    alarm(0);
}

static void run(const char *file, const char *agent, int editor, const char *mode, int cancel) {
    int fd, status;
    int pid = jarv_spawn(agent, file, "/", editor, 0, text, envp, 24, 80, &fd);
    assert(pid > 1);
    assert(fcntl(fd, F_GETFL) & O_NONBLOCK);
    assert(fcntl(fd, F_GETFD) & FD_CLOEXEC);
    expect(fd, mode);
    JarvChild child = {.pid = pid, .master = fd};
    assert(jarv_reap(&child, &status, 0) == 0);
    if (cancel) {
        jarv_stop(&child);
    } else {
        assert(jarv_resize(fd, 0, 20) == -1);
        assert(jarv_resize(fd, 17, 43) == 0);
        assert(write(fd, "go\n", 3) == 3);
        expect(fd, "received input");
    }
    assert(jarv_reap(&child, &status, 1) == 1);
    assert(status == (cancel ? 128 + SIGHUP : 0));
    assert(jarv_reap(&child, &status, 0) == -1);
    close(fd);
}

static void stop_group(const char *file, const char *behavior, int quitting) {
    int fd, status, marker[2];
    // The CLI and its worker inherit the write end. EOF proves both closed it.
    assert(pipe(marker) == 0);
    int pid = jarv_spawn("codex", file, "/", 0, 0, behavior, envp, 24, 80, &fd);
    assert(pid > 1);
    close(marker[1]);
    JarvChild child = {.pid = pid, .master = fd};
    expect(fd, "worker ready");
    struct pollfd p = {.fd=marker[0], .events=POLLIN};
    assert(poll(&p, 1, 0) == 0);
    jarv_stop(&child);
    double deadline = child.force_at;
    jarv_stop(&child);
    assert(deadline > 0 && child.force_at == deadline);
    int foreground = !strcmp(behavior, "foreground") || !strcmp(behavior, "pipeline");
    assert(child.foreground_first == foreground);
    assert(jarv_reap(&child, &status, 0) == 0);
    if (quitting) {
        while (!jarv_finish_stop(&child)) usleep(10000);
        close(fd);
    }
    assert(jarv_reap(&child, &status, 1) == 1 && status == 128 + SIGHUP);
    char byte;
    assert(poll(&p, 1, 2000) == 1 && read(marker[0], &byte, 1) == 0);
    assert(!child.pid);
    jarv_stop(&child);
    close(marker[0]);
    if (!quitting) close(fd);
}

int main(int argc, char *argv[]) {
    if (argc != 1) return echo_arguments(argc, argv);
    int fd, status;
    const char *file = argv[0]; // check.sh passes an absolute path.
    assert(jarv_spawn("nope", file, "/", 0, 0, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("codex", "codex", "/", 0, 0, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("aux", "/bin/zsh", "/", 0, 0, "input", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("shell", file, "/", 0, 0, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("claude", file, "/", 0, 0, "\r", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("claude", file, "/", 0, 0, "\x1b[H", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("codex", file, "/", 0, 0, "", envp, 0, -42, &fd) == -1);
    assert(jarv_spawn("coderabbit", file, "/", 1, 0, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("coderabbit", file, "/", 0, 0, "input", envp, 24, 80, &fd) == -1);
    // Continuing is Claude Code only, in review mode, without a prompt.
    assert(jarv_spawn("codex", file, "/", 0, 1, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("claude", file, "/", 1, 1, "", envp, 24, 80, &fd) == -1);
    assert(jarv_spawn("claude", file, "/", 0, 1, "hi", envp, 24, 80, &fd) == -1);
    int again = jarv_spawn("claude", "/bin/echo", "/", 0, 1, "", envp, 24, 80, &fd);
    assert(again > 1);
    expect(fd, "--permission-mode plan --continue");
    JarvChild resumed = {.pid = again, .master = fd};
    assert(jarv_reap(&resumed, &status, 1) == 1 && status == 0);
    close(fd);
    int reviewer = jarv_spawn("coderabbit", "/bin/echo", "/", 0, 0, "", envp, 24, 80, &fd);
    assert(reviewer > 1);
    expect(fd, "review --uncommitted");
    JarvChild review = {.pid = reviewer, .master = fd};
    assert(jarv_reap(&review, &status, 1) == 1 && !status);
    close(fd);
    int pid = jarv_spawn("codex", "/missing-cli", "/", 0, 0, "", envp, 24, 80, &fd);
    JarvChild missing = {.pid = pid, .master = fd};
    assert(pid > 1);
    expect(fd, "Unable to start here.");
    assert(jarv_reap(&missing, &status, 1) == 1 && status == 127);
    close(fd);
    delayed_reader(0);
    delayed_reader(1);
    run(file, "claude", 0, "ready plan", 0);
    run(file, "claude", 1, "ready default", 0);
    run(file, "codex", 0, "ready read-only", 0);
    run(file, "codex", 1, "ready workspace-write", 0);
    run(file, "codex", 0, "ready read-only", 1);
    stop_group(file, "normal", 0);
    stop_group(file, "ignore", 0);
    stop_group(file, "foreground", 0);
    stop_group(file, "foreground", 1);
    stop_group(file, "pipeline", 0);
    puts("Terminal modes, boundaries, resize, input, output and cancellation passed.");
    return 0;
}
