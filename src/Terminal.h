#ifndef JARV_TERMINAL_H
#define JARV_TERMINAL_H

// Returns the child PID, or -1. No command string is interpreted by a shell.
int jarv_spawn(const char *kind, const char *file, const char *folder,
               int writer, const char *prompt, char *const envp[],
               int rows, int cols, int *master);
int jarv_resize(int fd, int rows, int cols);
// 1: reaped, 0: running, -1: no longer our process. Retries EINTR.
int jarv_reap(int pid, int *status, int wait);
void jarv_signal_child(int pid, int force);

#endif
