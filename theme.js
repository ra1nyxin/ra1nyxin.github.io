(function () {
  var key = 'rainy-theme';
  var night = false;
  try { night = localStorage.getItem(key) === 'night'; } catch (e) {}
  function apply() {
    document.documentElement.classList.toggle('night', night);
    var button = document.querySelector('.theme-toggle');
    if (button) {
      button.textContent = night ? '☀ Day mode' : '☾ Night mode';
      button.setAttribute('aria-pressed', String(night));
    }
  }
  apply();
  document.addEventListener('DOMContentLoaded', function () {
    var button = document.querySelector('.theme-toggle');
    if (!button) return;
    apply();
    button.hidden = false;
    button.addEventListener('click', function () {
      night = !night;
      apply();
      try { localStorage.setItem(key, night ? 'night' : 'day'); } catch (e) {}
    });
  });
}());
