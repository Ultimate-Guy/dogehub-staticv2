// Test-only simulated Cosmic top-level coordinator. Not production code.
export function parentCoordinator(workerOrigin, scenario = 'normal') {
  const frame=document.querySelector('iframe');
  let active=null, popup=null;
  function popupListener(expectedOrigin, requestId) {
    const child=document.getElementById('dogehub-cloak-frame');
    addEventListener('message',event=>{
      if(event.origin!==expectedOrigin || event.source!==child.contentWindow || event.data?.type!=='dogehub-cloak-shell-ready') return;
      opener?.postMessage({type:'fixture-shell-ready',requestId},location.origin);
    });
  }
  addEventListener('message', event=>{
    if(event.source===frame.contentWindow && event.origin===workerOrigin && event.data?.type==='dogehub-cloak-parent-request' && !active){
      const {mode,requestId}=event.data;if(!['blank','blob'].includes(mode)||typeof requestId!=='string')return;
      active={mode,requestId,source:event.source};
      event.source.postMessage({type:'dogehub-cloak-parent-result',requestId,status:'prompted'},workerOrigin);
      const button=document.createElement('button');button.textContent='Open cloaked tab';document.body.appendChild(button);
      const cancel=document.createElement('button');cancel.textContent='Cancel cloak';document.body.appendChild(cancel);
      cancel.onclick=()=>{active.source.postMessage({type:'dogehub-cloak-parent-result',requestId,status:'cancelled'},workerOrigin);active=null;button.remove();cancel.remove()};
      button.onclick=()=>{
        popup=scenario==='blocked'?null:window.open('about:blank','_blank');
        if(!popup){active.source.postMessage({type:'dogehub-cloak-parent-result',requestId,status:'blocked'},workerOrigin);active=null;button.remove();cancel.remove();return;}
        const shell=new URL('/?cosmic_cloak_shell=1',workerOrigin).href;
        const script='('+popupListener.toString()+')('+JSON.stringify(workerOrigin)+','+JSON.stringify(requestId)+')';
        const html='<!doctype html><title>Cosmic Pr-xy</title><iframe id="dogehub-cloak-frame" sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation" src="'+shell+'"></iframe><scr'+'ipt>'+script+'</scr'+'ipt>';
        if(mode==='blob')popup.location.replace(URL.createObjectURL(new Blob([html],{type:'text/html'})));
        else {popup.document.open();popup.document.write(html);popup.document.close();}
      };
    } else if(active && popup && event.source===popup && event.origin===location.origin && event.data?.type==='fixture-shell-ready' && event.data.requestId===active.requestId){
      popup.opener=null; location.replace('https://www.google.com/');
    }
  });
}
