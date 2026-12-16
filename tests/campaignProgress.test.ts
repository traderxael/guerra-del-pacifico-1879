import { expect, it, vi } from 'vitest';
import { markBattleCompleted, loadCampaignProgress, campaignCompletion } from '../src/data/campaignData';

it('informa que no se guardó la victoria si el navegador bloquea almacenamiento', () => {
  vi.stubGlobal('window',{localStorage:{getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}}});
  const progress=markBattleCompleted('arica','chile');
  expect(progress.saved).toBe(false);
  expect(progress.completedBattles.arica).toEqual(['chile']);
});
it('conserva lecturas y registra una victoria por bando sin duplicarla', () => {
  const store=new Map([['gp_campaign_progress_v1',JSON.stringify({visited:['antofagasta'],completedBattles:{}})]]);
  vi.stubGlobal('window',{localStorage:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)}});
  markBattleCompleted('arica','chile'); markBattleCompleted('arica','chile'); markBattleCompleted('arica','peru');
  expect(loadCampaignProgress().visited).toContain('antofagasta');
  expect(loadCampaignProgress().completedBattles.arica).toEqual(['chile','peru']);
  expect(campaignCompletion().playableDone).toBe(1);
});
