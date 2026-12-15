export type OfferRuleInput={requestStatus:string;borrowerId:string;lenderId:string;requestedRaw:string;offeredRaw:string;proposedDueAt:Date;now?:Date}
export function offerRule(input:OfferRuleInput):'ok'|'self_lending'|'closed'|'amount'|'due_date'{
  if(input.borrowerId===input.lenderId)return 'self_lending'
  if(!['REQUESTED','OFFERED'].includes(input.requestStatus))return 'closed'
  if(BigInt(input.offeredRaw)>BigInt(input.requestedRaw))return 'amount'
  if(input.proposedDueAt<=(input.now??new Date()))return 'due_date'
  return 'ok'
}
export function canTransitionLoan(current:string,operation:'FUNDING'|'REPAYMENT'):{allowed:boolean;next:'FUNDED'|'REPAID'|null}{
  if(operation==='FUNDING')return current==='ACCEPTED'?{allowed:true,next:'FUNDED'}:{allowed:false,next:null}
  return current==='FUNDED'?{allowed:true,next:'REPAID'}:{allowed:false,next:null}
}
