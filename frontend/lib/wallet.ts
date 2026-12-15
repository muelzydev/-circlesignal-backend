export const SOLANA_DEVNET = 'solana:devnet'

export function supportsDevnet(chains: readonly string[]): boolean {
  return chains.includes(SOLANA_DEVNET)
}

export function hasDevnetAccount(accounts: readonly { address: string; chains: readonly string[] }[], address: string): boolean {
  return accounts.some(account => account.address === address && supportsDevnet(account.chains))
}

export function encodeBase58(bytes: Uint8Array): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let digits = [0]
  for (const byte of bytes) {
    let carry = byte
    for (let i = 0; i < digits.length; i++) { carry += digits[i] * 256; digits[i] = carry % 58; carry = Math.floor(carry / 58) }
    while (carry) { digits.push(carry % 58); carry = Math.floor(carry / 58) }
  }
  let zeros = 0; while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  return '1'.repeat(zeros) + (zeros === bytes.length ? '' : digits.reverse().map(digit => alphabet[digit]).join(''))
}
