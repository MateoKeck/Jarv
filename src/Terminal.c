#include "Terminal.h"
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <util.h>
#else
#include <pty.h>
#endif

static int good_size(int rows, int cols) {
    return rows > 0 && cols > 0 && rows <= 2000 && cols <= 2000;
}

static int good_prompt(const char *p) {
    size_t n = 0;
    for (const unsigned char *u = (const unsigned char *)p; *u; u++) {
        if (++n > 96000 || (*u < 32 && *u != 10) || *u == 127) return 0;
        if (*u == 0xc2 && u[1] >= 0x80 && u[1] <= 0x9f) return 0;
    }
    return 1;
}

int jarv_spawn(const char *kind, const char *file, const char *folder,
               int writer, int resume, const char *prompt, char *const envp[],
               int rows, int cols, int *master) {
    if (!kind || !file || *file != '/' || !folder || *folder != '/' ||
        !master || !prompt || !envp || !good_prompt(prompt) || !good_size(rows, cols)) {
        errno = EINVAL;
        return -1;
    }

    // Only Claude Code documents that its permission flag overrides a restored mode.
    if (resume && (strcmp(kind, "claude") != 0 || writer || *prompt)) {
        errno = EINVAL;
        return -1;
    }

    const char *args[9] = {file};
    size_t n = 1;
    if (strcmp(kind, "claude") == 0) {
        args[n++] = "--permission-mode";
        args[n++] = writer ? "default" : "plan";
        if (resume) args[n++] = "--continue";
    } else if (strcmp(kind, "codex") == 0) {
        args[n++] = "--sandbox";
        args[n++] = writer ? "workspace-write" : "read-only";
        args[n++] = "--ask-for-approval";
        args[n++] = "on-request";
    } else if (!strcmp(kind, "coderabbit") && !writer && !*prompt) {
        args[n++] = "review";
        args[n++] = "--uncommitted";
    } else if ((!strcmp(kind, "shell") || !strcmp(kind, "aux")) &&
               !strcmp(file, "/bin/zsh") && !*prompt && !writer) {
        args[n++] = "-l";
    } else {
        errno = EINVAL;
        return -1;
    }
    if (*prompt) {
        args[n++] = "--";
        args[n++] = prompt;
    }
    args[n] = NULL;

    struct winsize ws = {.ws_row = rows, .ws_col = cols};
    pid_t pid = forkpty(master, NULL, NULL, &ws);
    if (pid == -1) return -1;
    if (pid == 0) {
        // Avoid allocating, logging or calling the Swift runtime after fork.
        const int normal[] = {SIGPIPE, SIGCHLD, SIGINT, SIGQUIT, SIGHUP,
                              SIGTERM, SIGTSTP, SIGTTIN, SIGTTOU, SIGWINCH};
        for (size_t i = 0; i < sizeof(normal) / sizeof(normal[0]); ++i)
            signal(normal[i], SIG_DFL);
        sigset_t mask;
        sigemptyset(&mask);
        sigprocmask(SIG_SETMASK, &mask, NULL);
#ifdef __APPLE__
        // On Darwin, closing the last slave descriptor can discard output.
        // Touch the child's controlling tty so exit waits for a reader.
        // The kernel keeps this reference after close and across exec.
        // See https://bugs.ruby-lang.org/issues/20682
        int tty;
        do {
            tty = open("/dev/tty", O_WRONLY | O_CLOEXEC);
        } while (tty < 0 && errno == EINTR);
        if (tty < 0) {
            const char reason[] = "Unable to attach the terminal. Start a new session.\n";
            ssize_t printed = write(STDERR_FILENO, reason, sizeof(reason) - 1);
            (void)printed;
            _exit(126);
        }
        close(tty);
#endif
        if (chdir(folder) == 0) execve(file, (char *const *)args, envp);
        const char msg[] = "Unable to start here. Check the folder, CLI path and permissions.\n";
        ssize_t ignored = write(STDERR_FILENO, msg, sizeof(msg) - 1);
        (void)ignored;
        _exit(127);
    }
    if (fcntl(*master, F_SETFD, FD_CLOEXEC) == -1 ||
        fcntl(*master, F_SETFL, O_NONBLOCK) == -1) {
        int saved = errno;
        close(*master);
        kill(pid, SIGKILL);
        while (waitpid(pid, NULL, 0) == -1 && errno == EINTR) {}
        errno = saved;
        return -1;
    }
    return pid;
}

int jarv_resize(int fd, int rows, int cols) {
    if (!good_size(rows, cols)) {
        errno = EINVAL;
        return -1;
    }
    struct winsize ws = {.ws_row = rows, .ws_col = cols};
    return ioctl(fd, TIOCSWINSZ, &ws);
}

static double monotonic(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec + ts.tv_nsec / 1e9;
}

static void signal_group(int pid, int sig) {
    if (kill(-pid, sig) == -1) kill(pid, sig);
}

// Job-control shells put commands in a different process group. Never
// remember a foreground group ID across the grace period.
static int signal_foreground(JarvChild *child, int sig) {
    pid_t group;
    do {
        group = tcgetpgrp(child->master);
    } while (group < 0 && errno == EINTR);
    if (group <= 1 || group == child->pid || group == getpgrp()) return 0;
#ifdef __APPLE__
    // Darwin addresses the current foreground group through the open PTY.
    // TIOCSIG takes the signal number itself, not a pointer.
    int result;
    do {
        result = ioctl(child->master, TIOCSIG, sig);
    } while (result < 0 && errno == EINTR);
    return result == 0;
#else
    // Linux TIOCSIG cannot send HUP or KILL. Authenticate the session via
    // the PTY. A pipeline can outlive its first process (getsid -> ESRCH).
    pid_t sid = -1;
    if (ioctl(child->master, TIOCGSID, &sid) < 0 || sid != child->pid) return 0;
    pid_t leader_sid = getsid(group);
    if (leader_sid != sid && !(leader_sid < 0 && errno == ESRCH)) return 0;
    if (tcgetpgrp(child->master) != group) return 0;
    return kill(-group, sig) == 0;
#endif
}

void jarv_stop(JarvChild *child) {
    if (!child || child->pid <= 1 || child->force_at != 0) return;
    // Keep the shell attached until the foreground job has had its grace
    // period. Exiting the shell first would detach the controlling tty.
    child->foreground_first = signal_foreground(child, SIGHUP);
    if (!child->foreground_first) signal_group(child->pid, SIGHUP);
    child->force_at = monotonic() + 1.5;
}

int jarv_finish_stop(JarvChild *child) {
    if (!child || child->pid <= 1 || child->force_at <= 0) return 1;
    if (monotonic() < child->force_at) return 0;
    signal_foreground(child, SIGKILL);
    if (child->foreground_first) {
        child->foreground_first = 0;
        signal_group(child->pid, SIGHUP);
        child->force_at = monotonic() + 1.5;
        return 0;
    }
    // The unwaited-for leader still reserves its PID until the last signal.
    signal_group(child->pid, SIGKILL);
    child->force_at = -1;
    return 1;
}

int jarv_reap(JarvChild *child, int *status, int wait) {
    if (!child || child->pid <= 1 || !status) return -1;
    while (!jarv_finish_stop(child)) {
        if (!wait) return 0;
        usleep(10000);
    }
    int state;
    pid_t got;
    do {
        got = waitpid(child->pid, &state, wait ? 0 : WNOHANG);
    } while (got < 0 && errno == EINTR);
    if (!got) return 0;
    child->pid = 0;
    if (got < 0) return -1;
    *status = WIFEXITED(state) ? WEXITSTATUS(state)
             : WIFSIGNALED(state) ? 128 + WTERMSIG(state) : 1;
    return 1;
}
