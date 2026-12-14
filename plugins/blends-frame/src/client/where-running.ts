/** The foot line: a loopback address is this machine ("Running locally · port 3080"); any other is where the app is hosted ("Running at box.webboxes.ai"). */
export function whereRunning(location: Pick<Location, 'hostname' | 'host' | 'port' | 'protocol'>): string {
  const host = location.hostname.replace(/^\[|\]$/gu, '')
  const local = host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./u.test(host)
  if (!local) return `Running at ${location.host}`
  return `Running locally · port ${location.port || (location.protocol === 'https:' ? '443' : '80')}`
}
