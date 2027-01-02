#ifndef JARV_TERMINAL_H
#define JARV_TERMINAL_H

// Returns the child PID, or -1. No command string is interpreted by a shell.
int jarv_spawn(const char *kind, const char *file, const char *folder,
               int writer, int resume, const char *prompt, char *const envp[],
               int rows, int cols, int *master);
int jarv_resize(int fd, int rows, int cols);
// The owner must do all waits on this child here, from a single thread.
typedef struct {
    int pid;
    int master;
    int foreground_first;
    double force_at;
} JarvChild;
void jarv_stop(JarvChild *child);
// Nonblocking. After Stop, keep the master open until this returns 1.
// jarv_reap also advances these deadlines during normal polling.
int jarv_finish_stop(JarvChild *child);
// 1: reaped, 0: running or in the stop grace period, -1: no longer our child.
// With wait != 0, drain output or close the master first. A Mac child can
// be waiting for the last bytes to be read even while exiting.
int jarv_reap(JarvChild *child, int *status, int wait);

#endif
