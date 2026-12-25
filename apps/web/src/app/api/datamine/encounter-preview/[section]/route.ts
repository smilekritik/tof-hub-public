import { normalizeLocale } from '@tof-hub/i18n';
import { loadEncounterPreview } from '@/features/datamine/cards/encounter-preview-server';
import type { EncounterSection } from '@/features/datamine/cards/encounter-preview-contract';

const sections=new Set<EncounterSection>(['fce','raids','items']);
export async function GET(request:Request,{params}:{params:Promise<{section:string}>}){
  const {section}=await params;
  if(!sections.has(section as EncounterSection))return Response.json({error:'Unknown encounter preview'},{status:404});
  const locale=normalizeLocale(new URL(request.url).searchParams.get('locale'),'en');
  try{
    const data=await loadEncounterPreview(section as EncounterSection,locale);
    return data?Response.json(data,{headers:{'Cache-Control':'public, max-age=60'}}):Response.json({error:'Preview data unavailable'},{status:404,headers:{'Cache-Control':'no-store'}});
  }catch{return Response.json({error:'Preview data unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
