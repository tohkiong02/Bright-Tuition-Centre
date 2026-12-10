'use strict';

(function initSchedule() {
	const mondayIndex = (day) => (day + 6) % 7;
	const toMinutes = (value) => {
		const [hours, minutes] = value.split(':').map(Number);
		return hours * 60 + minutes;
	};

	const updateScheduleDates = () => {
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
			hour: 'numeric',
			minute: '2-digit',
		}).format(now);
		const minutesNow = now.getHours() * 60 + now.getMinutes();
		const todayDay = now.getDay();
		const todayWeekIndex = mondayIndex(todayDay);

		let todayCount = 0;
		document.querySelectorAll('.schedule-item[data-day]').forEach((item) => {
			item.classList.remove('is-today', 'is-upcoming', 'is-now', 'is-finished');
			item.querySelectorAll('.schedule-status').forEach((status) => status.remove());

			const classDay = Number(item.dataset.day);
			const isToday = classDay === todayDay;
			const start = toMinutes(item.dataset.start);
			const end = toMinutes(item.dataset.end);
			let state = 'upcoming';
			let label = 'Upcoming';

			if (isToday) {
				todayCount += 1;
				item.classList.add('is-today');
				if (minutesNow < start) {
					state = 'upcoming';
					label = 'Upcoming';
				} else if (minutesNow < end) {
					state = 'now';
					label = 'In progress';
				} else {
					state = 'finished';
					label = 'Finished';
				}
			} else if (mondayIndex(classDay) < todayWeekIndex) {
				state = 'finished';
				label = 'Finished';
			}

			item.classList.add(`is-${state}`);
			const status = document.createElement('span');
			status.className = `schedule-status ${state}`;
			status.textContent = label;
			item.querySelector('.schedule-when').appendChild(status);
		});

		const todayLine = document.getElementById('scheduleToday');
		if (todayLine) {
			todayLine.textContent = todayCount
				? `Today is ${todayLabel}. Today's classes are highlighted.`
				: `Today is ${todayLabel}. No classes are scheduled today.`;
		}
	};

	updateScheduleDates();
	setInterval(updateScheduleDates, 60000);
})();
