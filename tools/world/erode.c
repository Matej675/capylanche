// Stream-power erosion with uplift: gives believable alpine ridges and valleys for the distant mountains.
// gcc -O3 -o erode erode.c -lm ; ./erode N in.f32 out.f32 iterations dx uplift.f32
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef struct { float h; int i; } P;
static P *heap; static int hn;
static void push(float h, int i) { int k = hn++; while (k) { int p = (k - 1) / 2; if (heap[p].h <= h) break; heap[k] = heap[p]; k = p; } heap[k].h = h; heap[k].i = i; }
static P pop(void) { P r = heap[0], l = heap[--hn]; int k = 0; for (;;) { int c = 2 * k + 1; if (c >= hn) break; if (c + 1 < hn && heap[c + 1].h < heap[c].h) c++; if (heap[c].h >= l.h) break; heap[k] = heap[c]; k = c; } heap[k] = l; return r; }
int main(int argc, char **argv) {
  int N = atoi(argv[1]), it = atoi(argv[4]); float dx = atof(argv[5]); int M = N * N;
  float *h = malloc(M * 4), *u = malloc(M * 4), *A = malloc(M * 4), *t = malloc(M * 4); int *rec = malloc(M * 4), *ord = malloc(M * 4); char *seen = malloc(M); heap = malloc(M * 2 * sizeof(P));
  FILE *f = fopen(argv[2], "rb"); if (fread(h, 4, M, f) != (size_t)M) return 1; fclose(f); f = fopen(argv[6], "rb"); if (fread(u, 4, M, f) != (size_t)M) return 1; fclose(f);
  const int ox[8] = {1, -1, 0, 0, 1, 1, -1, -1}, oy[8] = {0, 0, 1, -1, 1, -1, 1, -1};
  const float K = 0.00009f, dt = 2500.0f, m = 0.45f, talus = 1.25f;
  unsigned rs = 12345u;
  for (int q = 0; q < it; q++) {
    // priority flood from the border: every cell gets a receiver, no lakes
    hn = 0; memset(seen, 0, M); int n = 0;
    for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) if (!x || !y || x == N - 1 || y == N - 1) { int i = y * N + x; seen[i] = 1; rec[i] = i; push(h[i], i); }
    while (hn) { P p = pop(); ord[n++] = p.i; int x = p.i % N, y = p.i / N; for (int k = 0; k < 8; k++) { int a = x + ox[k], b = y + oy[k]; if (a < 0 || b < 0 || a >= N || b >= N) continue; int j = b * N + a; if (seen[j]) continue; seen[j] = 1; rec[j] = p.i; push(h[j] > p.h ? h[j] : p.h + 1e-3f, j); } }
    // steepest descent where the flood allows it
    for (int i = 0; i < M; i++) { int x = i % N, y = i / N; if (!x || !y || x == N - 1 || y == N - 1) continue; float best = 0; int bi = -1; for (int k = 0; k < 8; k++) { int j = i + oy[k] * N + ox[k]; rs = rs * 1664525u + 1013904223u; float s = (h[i] - h[j]) / (k < 4 ? 1.0f : 1.41421f) * (0.72f + 0.56f * (float)(rs >> 8) / 16777216.0f); if (s > best) { best = s; bi = j; } } if (bi >= 0) rec[i] = bi; }
    for (int i = 0; i < M; i++) A[i] = dx * dx;
    // order by height (heap order is by flooded height, good enough upstream -> downstream)
    for (int k = M - 1; k >= 0; k--) { int i = ord[k]; if (rec[i] != i) A[rec[i]] += A[i]; }
    for (int k = 0; k < M; k++) { int i = ord[k], r = rec[i]; if (r == i) continue; float d = dx * ((abs(i % N - r % N) + abs(i / N - r / N)) == 2 ? 1.41421f : 1.0f); float c = K * dt * powf(A[i], m) / d; float hn_ = (h[i] + u[i] * dt + c * h[r]) / (1 + c); float mx = h[r] + talus * d; h[i] = hn_ > mx ? mx + (hn_ - mx) * 0.25f : hn_; }
    // a little hillslope diffusion
    memcpy(t, h, M * 4); for (int y = 1; y < N - 1; y++) for (int x = 1; x < N - 1; x++) { int i = y * N + x; h[i] = t[i] + 0.035f * (t[i - 1] + t[i + 1] + t[i - N] + t[i + N] - 4 * t[i]); }
  }
  f = fopen(argv[3], "wb"); fwrite(h, 4, M, f); fclose(f); return 0;
}
