/* Market reference strip, shown to everyone. TradingView's free ticker-tape widget, no key; it refreshes itself.
   Figures are for reference and may be delayed. Korea and Malaysia use US-listed funds (EWY, EWM) because the widget has no data for KOSPI or KLCI. */
(function () {
  var q; try { q = new URLSearchParams(location.search); } catch (e) { return; }
  if (q.has('nomk')) return; // on for everyone (Sunny, 18 Dec 2026); add ?nomk to hide it
  document.documentElement.classList.add('mk');
  var wrap = document.createElement('div'); wrap.id = 'mk-tape';
  wrap.innerHTML = '<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div></div><span class="mk-note">Reference figures, may be delayed</span>';
  var s = document.createElement('script');
  s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js'; s.async = true;
  s.textContent = JSON.stringify({
    symbols: [
      { proName: 'FOREXCOM:SPXUSD', title: 'S&P 500' },
      { proName: 'FOREXCOM:NSXUSD', title: 'Nasdaq 100' },
      { proName: 'FOREXCOM:DJI', title: 'Dow Jones' },
      { proName: 'OANDA:JP225USD', title: 'Nikkei 225' },
      { proName: 'AMEX:EWY', title: 'Korea (EWY fund)' },
      { proName: 'CAPITALCOM:SG25', title: 'Singapore 25' },
      { proName: 'HSI:HSI', title: 'Hang Seng' },
      { proName: 'SSE:000001', title: 'Shanghai Composite' },
      { proName: 'AMEX:EWM', title: 'Malaysia (EWM fund)' },
      { proName: 'BSE:SENSEX', title: 'Sensex (India)' }
    ],
    showSymbolLogo: false, colorTheme: 'dark', isTransparent: true, displayMode: 'compact', locale: 'en'
  });
  wrap.querySelector('.tradingview-widget-container').appendChild(s);
  var go = function () {
    document.body.appendChild(wrap);
    var place = function () {
      var h = document.querySelector('.header-ui-bar');
      var b = h ? h.getBoundingClientRect().bottom : 0;
      wrap.style.top = Math.round(b + 4) + 'px';
      document.documentElement.style.setProperty('--mk-shift', (wrap.offsetHeight + 6) + 'px');
    };
    place(); addEventListener('resize', place); setTimeout(place, 1500); setTimeout(place, 4000);
  };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
