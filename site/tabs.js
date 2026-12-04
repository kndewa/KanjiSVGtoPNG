// 탭 전환 (획순 이미지 / 풀이 추천). 다른 스크립트에 문제가 생겨도 탭은 늘 바뀌도록 따로 둔다.
(function () {
  var TABS = {
    strokes: { h1: '한자 획순 이미지 만들기', title: '한자 획순 이미지' },
    suggest: { h1: '한자 풀이 추천', title: '한자 풀이 추천' },
  };
  function showTab() {
    var name = location.hash === '#suggest' ? 'suggest' : 'strokes';
    Object.keys(TABS).forEach(function (k) {
      var tab = document.getElementById('tab-' + k);
      var view = document.getElementById('view-' + k);
      if (view) view.hidden = k !== name;
      if (tab) {
        tab.setAttribute('aria-selected', String(k === name));
        tab.classList.toggle('active', k === name);
      }
    });
    var h1 = document.querySelector('h1');
    if (h1) h1.textContent = TABS[name].h1;
    document.title = TABS[name].title;
  }
  window.addEventListener('hashchange', showTab);
  showTab();
})();
