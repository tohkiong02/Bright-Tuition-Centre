'use strict';

(function initSchedule() {
	const now = new Date();
	const scheduleYear = 2027;
	document.querySelectorAll('[data-calendar-year]').forEach((el) => {
		el.textContent = String(scheduleYear);
	});
	document.title = `Bright Tuition Centre — Class Schedule ${scheduleYear}`;

	const todayLabel = new Intl.DateTimeFormat(undefined, {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
	}).format(now);
	const todayLine = document.getElementById('scheduleToday');
	if (todayLine) {
		todayLine.textContent = `Today is ${todayLabel}.`;
	}
})();
