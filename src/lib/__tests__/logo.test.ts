import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'
import { addSecurityHeaders } from '../security-headers'
import { MAX_LOGO_LENGTH, fitWithin, shrinkLogo } from '../logo'

describe('fitting a logo in a square', () => {
  it.each([
    ['wide', 1000, 100, { width: 320, height: 32 }],
    ['tall', 100, 1000, { width: 32, height: 320 }],
    ['small, which is not enlarged', 64, 32, { width: 64, height: 32 }],
    ['a hairline, which keeps a pixel', 5000, 2, { width: 320, height: 1 }],
  ])('%s', (_name, width, height, fitted) => {
    expect(fitWithin(width, height, 320)).toEqual(fitted)
  })
})

describe('shrinking a logo', () => {
  const file = new File(['x'], 'logo.png', { type: 'image/png' })
  const drawn: number[] = []
  const sources: string[] = []
  let size = { naturalWidth: 640, naturalHeight: 640 }
  let decode = async () => {}
  /** How long a PNG of this width comes out. */
  let lengthAt = (_width: number) => 100

  beforeEach(() => {
    drawn.length = 0
    sources.length = 0
    size = { naturalWidth: 640, naturalHeight: 640 }
    decode = async () => {}
    lengthAt = () => 100
    vi.stubGlobal('Image', class {
      naturalWidth = size.naturalWidth
      naturalHeight = size.naturalHeight
      decode = decode
      set src(address: string) {
        sources.push(address)
      }
    })
    vi.stubGlobal('FileReader', class {
      result = 'data:image/png;base64,eA=='
      onload = () => {}
      readAsDataURL() {
        this.onload()
      }
    })
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => {} }),
        toDataURL() {
          drawn.push(this.width)
          return 'x'.repeat(lengthAt(this.width))
        },
      }),
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('stops at the first size that is small enough', async () => {
    lengthAt = (width) => (width > 200 ? MAX_LOGO_LENGTH + 1 : MAX_LOGO_LENGTH)
    expect(await shrinkLogo(file)).toHaveLength(MAX_LOGO_LENGTH)
    expect(drawn).toEqual([320, 256, 192])
  })

  it("reads the file in a way the site's security policy allows", async () => {
    await shrinkLogo(file)
    const policy = addSecurityHeaders(new NextResponse()).headers.get('Content-Security-Policy')
    const [scheme] = sources[0].split(':')
    expect(policy).toMatch(new RegExp(`img-src[^;]* ${scheme}:`))
  })

  it('draws an SVG that has no size of its own', async () => {
    size = { naturalWidth: 0, naturalHeight: 0 }
    await shrinkLogo(file)
    expect(drawn).toEqual([320])
  })

  it('refuses a file that is not a picture', async () => {
    decode = async () => {
      throw new Error('not a picture')
    }
    await expect(shrinkLogo(file)).rejects.toThrow('not a picture')
  })

  it('ends at a size that fits even with no compression, and gives up after it', async () => {
    lengthAt = () => MAX_LOGO_LENGTH + 1
    await expect(shrinkLogo(file)).rejects.toThrow('too detailed')
    const rawBytes = drawn.at(-1)! ** 2 * 4
    expect((rawBytes * 4) / 3).toBeLessThan(MAX_LOGO_LENGTH)
  })
})
