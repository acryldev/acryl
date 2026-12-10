// `ACRYL_TIMING=1` prints one line per phase: `acryl timing: <phase> <ms>` (spec 001 T101). Off unless the variable is 1.
export const timed = (phase, start) => {
  if (process.env.ACRYL_TIMING === '1') console.log(`acryl timing: ${phase} ${Number((process.hrtime.bigint() - start) / 1000000n)}`)
}
