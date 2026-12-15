export const SOLANA_DEVNET = 'solana:devnet'

export function supportsDevnet(chains: readonly string[]): boolean {
  return chains.includes(SOLANA_DEVNET)
}

export function hasDevnetAccount(accounts: readonly { address: string; chains: readonly string[] }[], address: string): boolean {
  return accounts.some(account => account.address === address && supportsDevnet(account.chains))
}
