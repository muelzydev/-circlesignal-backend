import type { AppConfig } from './config.js'

export type CoinMarketContext={
  token:{coinGeckoId:string;name:string;symbol:string;network:'solana'}
  market:{currency:'usd';price:number;marketCap:number|null;volume24h:number|null;high24h:number|null;low24h:number|null;change24hPercent:number|null}
  providerUpdatedAt:string
  fetchedAt:string
}

type CoinGeckoMarketRow={id?:unknown;name?:unknown;symbol?:unknown;current_price?:unknown;market_cap?:unknown;total_volume?:unknown;high_24h?:unknown;low_24h?:unknown;price_change_percentage_24h?:unknown;last_updated?:unknown}

export class MarketProviderError extends Error {
  constructor(readonly reason:'provider_error'|'rate_limited'|'unsupported_token'|'invalid_response'|'provider_unreachable',readonly providerStatus?:number){super(reason);this.name='MarketProviderError'}
}
const numeric=(value:unknown):number|null=>typeof value==='number'&&Number.isFinite(value)?value:null

export async function fetchCoinMarketContext(config:AppConfig,fetcher:typeof fetch=fetch):Promise<CoinMarketContext>{
  if(!config.coingeckoEnabled||!config.COINGECKO_API_KEY)throw new MarketProviderError('provider_unreachable')
  const base=config.COINGECKO_API_BASE.replace(/\/$/,'')
  const query=new URLSearchParams({vs_currency:'usd',ids:config.COINGECKO_MARKET_COIN_ID,precision:'full'})
  let response:Response
  try{response=await fetcher(`${base}/coins/markets?${query.toString()}`,{headers:{accept:'application/json',[config.COINGECKO_API_KEY_HEADER]:config.COINGECKO_API_KEY},signal:AbortSignal.timeout(8000)})}catch{throw new MarketProviderError('provider_unreachable')}
  if(response.status===429)throw new MarketProviderError('rate_limited')
  if(!response.ok)throw new MarketProviderError('provider_error',response.status)
  let rows:unknown
  try{rows=await response.json()}catch{throw new MarketProviderError('invalid_response')}
  if(!Array.isArray(rows))throw new MarketProviderError('invalid_response')
  const row=rows.find((item):item is CoinGeckoMarketRow=>Boolean(item&&typeof item==='object'&&(item as CoinGeckoMarketRow).id===config.COINGECKO_MARKET_COIN_ID))
  if(!row)throw new MarketProviderError('unsupported_token')
  if(typeof row.name!=='string'||typeof row.symbol!=='string'||numeric(row.current_price)===null||typeof row.last_updated!=='string'||!Number.isFinite(Date.parse(row.last_updated)))throw new MarketProviderError('invalid_response')
  return {
    token:{coinGeckoId:config.COINGECKO_MARKET_COIN_ID,name:row.name,symbol:row.symbol.toUpperCase(),network:'solana'},
    market:{currency:'usd',price:numeric(row.current_price)!,marketCap:numeric(row.market_cap),volume24h:numeric(row.total_volume),high24h:numeric(row.high_24h),low24h:numeric(row.low_24h),change24hPercent:numeric(row.price_change_percentage_24h)},
    providerUpdatedAt:new Date(row.last_updated).toISOString(),fetchedAt:new Date().toISOString(),
  }
}
