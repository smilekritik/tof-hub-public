import {normalizeLocale} from '@tof-hub/i18n';
import {loadFloorPreview} from '@/features/datamine/cards/floor-preview-server';
import type {FloorPreviewSection} from '@/features/datamine/cards/floor-preview-contract';
const sections=new Set<FloorPreviewSection>(['oow','bygone','seq']);
export async function GET(request:Request,{params}:{params:Promise<{section:string}>}){
  const {section}=await params;if(!sections.has(section as FloorPreviewSection))return Response.json({error:'Unknown preview'},{status:404});
  const query=new URL(request.url).searchParams,locale=normalizeLocale(query.get('locale'),'en'),mode=query.get('server')==='mmo'?'mmo':'gacha';
  try{const data=await loadFloorPreview(section as FloorPreviewSection,locale,mode);
    return data?Response.json(data,{headers:{'Cache-Control':'public, max-age=60'}}):Response.json({error:'Preview data unavailable'},{status:404,headers:{'Cache-Control':'no-store'}});
  }catch{return Response.json({error:'Preview data unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}