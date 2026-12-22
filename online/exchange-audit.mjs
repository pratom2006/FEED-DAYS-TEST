import {itemState,matchesItem} from './ledger.mjs';

// The key is the listing UUID. A buyer can resell the very same item before
// the previous seller collects. Sold rows represent money, never a second item.
function requireEntry(ok){
  if(!ok)throw Error('Exchange history mismatch');
}
const validPrice=n=>Number.isSafeInteger(n)&&n>0;
const slot=entry=>/^bag\/(?:[0-9]|[1-7][0-9])$/.test(entry?.where);

export function advanceListing(state,row,changes){
  const {action,listing,hero,prior,balance}=row;
  requireEntry(typeof listing==='string'&&listing.length&&hero&&
    Number.isSafeInteger(prior)&&Number.isSafeInteger(balance)&&prior>=0&&balance>=0);
  const [change]=changes;
  if(action==='exchange.list'){
    requireEntry(!state&&changes.length===1&&change.id&&slot(change.from)&&
      !change.to&&prior===balance);
    // 4.99 did not log the asking price. The buyer's actual debit still
    // establishes the only amount that can be collected on a legacy sale.
    if(change.from.details||change.price!==undefined)requireEntry(validPrice(change.price));
    return {seller:hero,itemId:change.id,item:change.from,price:change.price,sold:0};
  }
  requireEntry(state&&!state.closed);
  if(action==='exchange.claim'){
    requireEntry(state.sold&&hero===state.seller&&!changes.length&&balance-prior===state.price);
    return {...state,closed:true};
  }
  requireEntry(!state.sold&&changes.length===1&&!change.from&&slot(change.to)&&
    change.id===state.itemId&&matchesItem(state.item,{...change.to,where:state.item.where}));
  if(action==='exchange.cancel'){
    requireEntry(hero===state.seller&&prior===balance);
    return {...state,closed:true};
  }
  const paid=prior-balance;
  requireEntry(action==='exchange.buy'&&hero!==state.seller&&validPrice(paid)&&
    (state.price===undefined||state.price===paid));
  return {...state,price:paid,sold:1};
}

export function checkListing(state,row){
  if(!row){
    requireEntry(state?.closed);
    return;
  }
  requireEntry(state&&!state.closed&&row.seller===state.seller&&row.itemId===state.itemId&&
    row.sold===state.sold&&validPrice(row.price)&&(state.price===undefined||state.price===row.price));
  const item=JSON.parse(row.item);
  requireEntry(item.id===row.itemId&&item.name===row.name&&item.tier===row.tier&&
    matchesItem(state.item,itemState(item,state.item.where)));
}

// Point queries for interactive actions. A full replay runs only on snapshots.
export function listingGuard(db){
  const events=db.prepare(`SELECT hero,action,prior,balance,changes,listing FROM economy_log
    WHERE listing=? AND action LIKE 'exchange.%' ORDER BY id`);
  const missing=db.prepare(`SELECT 1 FROM economy_log l WHERE l.action='exchange.list' AND l.hero=?
    AND NOT EXISTS(SELECT 1 FROM exchange_items e WHERE e.id=l.listing AND e.seller=l.hero)
    AND NOT EXISTS(SELECT 1 FROM economy_log x WHERE x.listing=l.listing
      AND x.action IN ('exchange.cancel','exchange.claim')) LIMIT 1`);
  function check(id,row){
    let state;
    for(const event of events.iterate(id))
      state=advanceListing(state,event,JSON.parse(event.changes));
    checkListing(state,row);
  }
  return {check,missing:hero=>!!missing.get(hero)};
}
