'use strict';

(function initCommon() {
	const yearEl = document.getElementById('year');
	if (yearEl) {
		yearEl.textContent = String(new Date().getFullYear());
	}

	const toggle = document.querySelector('.nav-toggle');
	const nav = document.getElementById('siteNav');
	if (toggle && nav) {
		toggle.addEventListener('click', () => {
			const open = nav.classList.toggle('is-open');
			toggle.setAttribute('aria-expanded', String(open));
		});
	}
})();
