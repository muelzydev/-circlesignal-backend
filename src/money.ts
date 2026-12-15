/** Parse a user-facing decimal token amount into base units without floating point. */
export function decimalToRaw(value:string,decimals:number):string{
  if(!Number.isInteger(decimals)||decimals<0||decimals>18)throw new Error('Invalid token decimals.')
  const text=value.trim();if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text))throw new Error('Enter a non-negative decimal amount.')
  const [whole,fraction='']=text.split('.');if(fraction.length>decimals)throw new Error(`Amount supports at most ${decimals} decimal places.`)
  const raw=BigInt(whole!)*(10n**BigInt(decimals))+BigInt((fraction+'0'.repeat(decimals)).slice(0,decimals)||'0')
  return raw.toString()
}
export function rawToDecimal(raw:string,decimals:number):string{
  if(!/^(0|[1-9]\d*)$/.test(raw)||!Number.isInteger(decimals)||decimals<0||decimals>18)throw new Error('Invalid raw amount or decimals.')
  const factor=10n**BigInt(decimals),n=BigInt(raw),whole=n/factor
  if(decimals===0)return whole.toString()
  const fraction=(n%factor).toString().padStart(decimals,'0').replace(/0+$/,'')
  return fraction?`${whole}.${fraction}`:whole.toString()
}
