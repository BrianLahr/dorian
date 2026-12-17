'use strict';
const entries = Array.from(document.querySelectorAll('.contents nav a'),
  link => [link, document.querySelector(link.hash)]);
let previous;
function indicateSection() {
  let current = entries[0][0];
  for (const [link, section] of entries) {
    if (section.getBoundingClientRect().top <= 125) current = link;
  }
  if (current !== previous) {
    previous?.removeAttribute('aria-current');
    current.setAttribute('aria-current', 'location');
    previous = current;
  }
}
window.addEventListener('scroll', indicateSection, {passive: true});
window.addEventListener('resize', indicateSection);
indicateSection();
