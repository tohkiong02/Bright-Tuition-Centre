'use strict';

(function initHome() {
	const scheduleYear = 2027;
	document.querySelectorAll('[data-calendar-year]').forEach((el) => {
		el.textContent = String(scheduleYear);
	});
})();
