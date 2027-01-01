import type { BuildCatalog, BuildDraft } from "./types";

export function equippedTitanLevel(gear: BuildDraft["gear"], id: string) {
  return gear.reduce((level, piece) => level +
    (piece.equipped && piece.titan && piece.rareId === id ? piece.rareLevel : 0), 0);
}

/** Unreal SimpleCurve: linear interpolation with constant endpoint extrapolation.
 * An unequipped/zero-level property is absent, rather than the curve's Lv. 1 value. */
export function titanRareEffect(id:string,level:number,catalog:BuildCatalog) {
  if(!Number.isFinite(level)||level<0)return null;
  const item=catalog.reference.titanRare.items.find(item=>item.id===id);
  if(!item)return null;
  const evaluate=(curve:{level:number;value:number}[])=>{
    if(!curve?.length)return null;
    if(level===0)return 0;
    if(level<=curve[0].level)return curve[0].value;
    const upper=curve.findIndex(point=>point.level>=level);
    if(upper===-1)return curve.at(-1)!.value;
    const a=curve[upper-1],b=curve[upper];
    return a.value+(b.value-a.value)*(level-a.level)/(b.level-a.level);
  };
  const value=evaluate(item.effectCurve),displayValue=evaluate(item.displayCurve);
  return value===null||displayValue===null?null:{value,displayValue};
}
