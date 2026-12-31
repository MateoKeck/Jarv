#ifndef JARV_TERMINAL_H
#define JARV_TERMINAL_H

// Returns the child PID, or -1. No command string is interpreted by a shell.
int jarv_spawn(const char *kind, const char *file, const char *folder,
               int writer, const char *prompt, char *const envp[],
               int rows, int cols, int *master);
int jarv_resize(int fd, int rows, int cols);
// The owner must do all waits on this child here, from a single thread.
typedef struct {
    int pid;
    double force_at;
} JarvChild;
void jarv_stop(JarvChild *child);
// 1: reaped, 0: running or in the stop grace period, -1: no longer our child.
int jarv_reap(JarvChild *child, int *status, int wait);

#endif
