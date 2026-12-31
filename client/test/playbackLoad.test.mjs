import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playbackSyncInterval, playbackSyncAction, storePlaybackProgress, mergeVerifiedHistoryProgress, clearLocalPlaybackProgress } from '../src/utils/playbackLoad.js';

test('Rumble and history remain responsive; lower-priority analytics sync less often',()=>{
  assert.equal(playbackSyncInterval('rumble',0),120000);
  assert.equal(playbackSyncInterval('youtube',0),240000);
  assert.equal(playbackSyncInterval('direct',0),240000);
  const now=300000,base={now,lastAt:now-20000,intervalMs:120000,progressPercent:85,completionSent:false};
  assert.equal(playbackSyncAction(base),'complete');
  assert.equal(playbackSyncAction({...base,completionSent:true}),null);
  assert.equal(playbackSyncAction({...base,completionSent:true,lastAt:now-120000}),'progress');
});
test('local progress is account-scoped, only enhances valid server history, and can be cleared',()=>{
  const map=new Map();
  const storage={get length(){return map.size;},key:i=>[...map.keys()][i],setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)};
  const entry={contentType:'donghua',contentId:'title',episodeNumber:2,watchedAt:new Date(1000),progressPercent:5};
  storePlaybackProgress({accountId:'user-a',type:'donghua',contentId:'title',episodeNumber:2,currentTime:80,duration:100,updatedAt:2000},storage);
  assert.equal(mergeVerifiedHistoryProgress([entry],'user-a',storage)[0].progressPercent,80);
  assert.equal(mergeVerifiedHistoryProgress([entry],'user-b',storage)[0].progressPercent,5);
  assert.deepEqual(mergeVerifiedHistoryProgress([],'user-a',storage),[]);
  assert.equal(mergeVerifiedHistoryProgress([{...entry,episodeNumber:1}],'user-a',storage)[0].progressPercent,5);
  clearLocalPlaybackProgress('user-a','title',storage);
  assert.equal(mergeVerifiedHistoryProgress([entry],'user-a',storage)[0].progressPercent,5);
});
