// Bare imports from a file placed in the app's own folder (as the loader's baseUrl is), so they must go through the bundle overlay (Bun spike).
for (const name of process.argv.slice(2)) {
  try {
    await import(name)
    console.log(`ok ${name}`)
  } catch (error) {
    console.log(`FAIL ${name}: ${error?.stack ?? error}`.slice(0, 1200))
  }
}
