// The editor, server and local save reader share the same Thai-aware limit.
// Bound input before normalizing or segmenting. Spaces cannot hide a blank
// name, and a combining mark must belong to a letter or digit.
const segments=typeof Intl.Segmenter==='function'?new Intl.Segmenter('th',{granularity:'grapheme'}):null;
export function normalizePetName(input){
  if(typeof input!=='string'||input.length>128||/[^\p{L}\p{Nd}\p{Mn}\p{Mc} ]|\p{Default_Ignorable_Code_Point}/u.test(input))return null;
  const name=input.normalize('NFC').trim().replace(/ +/g,' ');
  if(!name||/(?:^| )\p{M}|\p{M}{5}/u.test(name))return null;
  let count=0;
  const units=segments?segments.segment(name):name.replace(/\p{M}/gu,'');
  for(const _ of units)if(++count>16)return null;
  return name;
}
