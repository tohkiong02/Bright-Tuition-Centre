'use strict';

(function initContact() {
	const updateContactDates = () => {
		const now = new Date();
		const day = now.getDay();
		const minutesNow = now.getHours() * 60 + now.getMinutes();
		const isOpen = day >= 1 && day <= 5 && minutesNow >= 18 * 60 && minutesNow < 21 * 60;
		const hoursStatus = document.getElementById('hoursStatus');
		if (!hoursStatus) return;
		hoursStatus.className = isOpen ? 'hours-status open' : 'hours-status closed';
		hoursStatus.textContent = isOpen ? 'Open now' : 'Closed now';
	};

	updateContactDates();
	setInterval(updateContactDates, 60000);
})();
