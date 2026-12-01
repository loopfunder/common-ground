import test from 'node:test';
import assert from 'node:assert/strict';
import {loadDistricts} from '../src/data.js';
const self = {slug:'common-ground',title:'Common Ground',built:1,total:2,recent:[]};
const neighbor = {slug:'garden',title:'Garden',built:1,total:2,recent:[]};
for (const source of ['live','snapshot','activity']) {
  test('the host world stays out of the '+source+' district list',async ()=>{
    const boards=[];
    const fetcher=async url=>{
      if(url==='./src/districts.json') return Response.json([self,neighbor]);
      const query=new URL(url).searchParams;
      switch(query.get('action')){
        case 'projects':
          if(source!=='live') throw Error('offline');
          return Response.json({projects:[self,neighbor]});
        case 'board': {
          const slug=query.get('project');
          boards.push(slug);
          return Response.json({project:{slug},counters:{open:1}});
        }
        case 'activity':
          if(source==='snapshot') throw Error('offline');
          return Response.json({cursor:'1',live:[],events:[{project:self.slug,kind:'accepted'}]});
      }
      throw Error('unexpected feed');
    };
    const districts=await loadDistricts(fetcher);
    assert.deepEqual(districts.map(d=>d.slug),[neighbor.slug]);
    assert.deepEqual(boards,source==='live'?[neighbor.slug]:[]);
  });
}
