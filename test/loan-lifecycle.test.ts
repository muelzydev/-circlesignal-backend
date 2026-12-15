import { describe,expect,it } from 'vitest'
import { canVerifyFunding,canVerifyRepayment,requestAcceptsOffers,requestExpired } from '../src/loan-lifecycle.js'
describe('loan lifecycle boundaries',()=>{
 const now=new Date('2026-12-11T12:00:00.000Z')
 it('permits offers only while a request is active and before the exact expiry boundary',()=>{expect(requestAcceptsOffers('REQUESTED',new Date(now.getTime()+1),now)).toBe(true);expect(requestAcceptsOffers('OFFERED',now,now)).toBe(false);expect(requestAcceptsOffers('REQUESTED',new Date(now.getTime()-1),now)).toBe(false);expect(requestAcceptsOffers('ACCEPTED',new Date(now.getTime()+1),now)).toBe(false)})
 it('defines expiry as deadline less than or equal to server time',()=>{expect(requestExpired(now,now)).toBe(true);expect(requestExpired(new Date(now.getTime()+1),now)).toBe(false)})
 it('allows funding and repayment verification only from their source states',()=>{expect(canVerifyFunding('ACCEPTED')).toBe(true);expect(canVerifyFunding('FUNDED')).toBe(false);expect(canVerifyRepayment('FUNDED')).toBe(true);expect(canVerifyRepayment('REPAID')).toBe(false)})
})
