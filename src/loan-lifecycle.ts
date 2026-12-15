export type RequestState='REQUESTED'|'OFFERED'|'ACCEPTED'|'CANCELLED'|'EXPIRED'
export function requestAcceptsOffers(state:RequestState,expiresAt:Date,now:Date):boolean{return (state==='REQUESTED'||state==='OFFERED')&&expiresAt.getTime()>now.getTime()}
export function requestExpired(expiresAt:Date,now:Date):boolean{return expiresAt.getTime()<=now.getTime()}
export function canVerifyFunding(loanState:string):boolean{return loanState==='ACCEPTED'}
export function canVerifyRepayment(loanState:string):boolean{return loanState==='FUNDED'}
