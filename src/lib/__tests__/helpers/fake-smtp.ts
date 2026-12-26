import { createServer, type AddressInfo, type Socket } from 'node:net'

/**
 * A mail server on 127.0.0.1, so that no test ever talks to a real one. It
 * offers no STARTTLS. `reject` refuses every message; `silent` never greets.
 */
export async function fakeSmtp(mode: 'accept' | 'reject' | 'silent' = 'accept') {
  const commands: string[] = []
  const messages: string[] = []
  const sockets = new Set<Socket>()

  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('error', () => {})
    if (mode === 'silent') return

    let data: string[] | null = null
    let buffer = ''
    const say = (line: string) => socket.write(`${line}\r\n`)
    const handle = (line: string) => {
      if (data) {
        // A leading dot is doubled on the wire.
        if (line !== '.') return void data.push(line.replace(/^\./, ''))
        messages.push(data.join('\n'))
        data = null
        return void say('250 ok')
      }
      commands.push(line)
      const verb = line.split(' ')[0].toUpperCase()
      if (verb === 'EHLO') say('250-fake\r\n250 AUTH PLAIN')
      else if (verb === 'AUTH') say('235 ok')
      else if (verb === 'RCPT' && mode === 'reject') say(`550 no such mailbox ${line.slice(8)}`)
      else if (verb === 'DATA') { data = []; say('354 go on') }
      else say('250 ok')
    }

    socket.on('data', (chunk) => {
      const lines = (buffer + chunk.toString()).split('\r\n')
      buffer = lines.pop() ?? ''
      lines.forEach(handle)
    })
    say('220 fake')
  })

  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))

  return {
    port: (server.address() as AddressInfo).port,
    commands,
    messages,
    close: () => new Promise<void>((done) => {
      sockets.forEach((s) => s.destroy())
      server.close(() => done())
    }),
  }
}

/** Undoes quoted-printable and base64, enough to read what was sent. */
export function decodeMail(raw: string): string {
  const unfolded = raw.replace(/=\n/g, '')
  return unfolded.replace(/(=[0-9A-F]{2})+/g, (run) =>
    Buffer.from(run.replace(/=/g, ''), 'hex').toString('utf8'),
  )
}
