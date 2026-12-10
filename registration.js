'use strict';

(function initRegistration() {
	const localDateValue = (date) => {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		return `${year}-${month}-${day}`;
	};

	const applyLocalToday = (forceDeclarationDate) => {
		const now = new Date();
		const today = localDateValue(now);
		const decDate = document.getElementById('declarationDate');
		if (decDate) {
			decDate.max = today;
			if (forceDeclarationDate || !decDate.value) decDate.value = today;
		}
		const dob = document.getElementById('dateOfBirth');
		if (dob) {
			dob.max = today;
			dob.min = '1980-01-01';
		}
		return today;
	};

	applyLocalToday(false);
	const form = document.getElementById('registrationForm');
	const message = document.getElementById('formMessage');
	if (!form || !message) return;

	const submitButton = form.querySelector('button[type="submit"]');
	const REGISTER_ENDPOINT = '/api/register';
	const sampleBanner = document.getElementById('sampleModeBanner');

	const toYearCode = (value) => {
		if (!value) return '';
		const match = value.match(/\d+/);
		if (!match) return value.trim();
		return match[0].padStart(2, '0');
	};

	const setLoading = (isLoading) => {
		if (!submitButton) return;
		const defaultText = submitButton.dataset.defaultText || 'Submit Registration';
		submitButton.disabled = isLoading;
		submitButton.textContent = isLoading ? 'Submitting…' : defaultText;
	};

	const getAllowedCategories = (yearText) => {
		const num = parseInt((yearText.match(/\d+/) || [0])[0], 10);
		if (!num) return [];
		if (num === 6) return ['PSR'];
		if (num >= 7 && num <= 8) return ['SPE'];
		if (num >= 9 && num <= 11) return ['OLVL'];
		if (num >= 12 && num <= 13) return ['ALVL'];
		return [];
	};

	const updatePriceSummary = () => {
		const summary = document.getElementById('priceSummary');
		if (!summary) return;
		const selected = Array.from(document.querySelectorAll('#subjectOptions input[type="checkbox"]:checked'));
		const counts = { PSR: 0, SPE: 0, OLVL: 0, ALVL: 0 };
		selected.forEach((box) => {
			const cat = (box.getAttribute('data-cats') || '').trim();
			if (Object.prototype.hasOwnProperty.call(counts, cat)) counts[cat] += 1;
		});

		const labels = { PSR: 'PSR', SPE: 'SPE', OLVL: 'O Level', ALVL: 'A Level' };
		const pricing = {
			PSR: { lt4: 50, gte4: 45 },
			SPE: { lt4: 70, gte4: 60 },
			OLVL: { lt4: 80, gte4: 70 },
			ALVL: { monthly: 120, advance3: 300 },
		};

		const rows = [];
		let grand = 0;
		let advanceNote = '';
		Object.entries(counts).forEach(([cat, count]) => {
			if (!count) return;
			let total = 0;
			let breakdown = '';
			if (cat === 'ALVL') {
				total = pricing.ALVL.monthly * count;
				breakdown = `${count} × $${pricing.ALVL.monthly} = $${total} per month`;
				advanceNote = `<div><strong>A Level 3-month advance (optional, instead of monthly):</strong> ${count} × $${pricing.ALVL.advance3} = $${pricing.ALVL.advance3 * count}</div>`;
			} else {
				const rate = count >= 4 ? pricing[cat].gte4 : pricing[cat].lt4;
				total = rate * count;
				const packageLabel = count >= 4 ? ' (4-subject package rate)' : '';
				breakdown = `${count} × $${rate} = $${total}${packageLabel}`;
			}
			grand += total;
			rows.push(`<div><strong>${labels[cat]}</strong>: ${count} subject(s) — ${breakdown}</div>`);
		});
		if (advanceNote) rows.push(advanceNote);
		const regFee = selected.length > 0 ? 20 : 0;
		if (regFee > 0) rows.push(`<div><strong>Registration Fee:</strong> $${regFee}</div>`);
		rows.push(`<div class="price-total"><strong>Total:</strong> $${grand}</div>`);
		rows.push(`<div><strong>Lump Sum (incl. registration):</strong> $${grand + regFee}</div>`);
		summary.innerHTML = rows.join('');
	};

	const updateSubjectConstraints = () => {
		const getBox = (val) => document.querySelector(`#subjectOptions input[type="checkbox"][value="${CSS.escape(val)}"]`);
		const setDisabled = (box, disabled) => {
			if (!box) return;
			const hiddenByFilter = box.parentElement.style.display === 'none';
			const shouldDisable = hiddenByFilter || disabled;
			if (shouldDisable && box.checked) {
				box.checked = false;
			}
			box.disabled = shouldDisable;
			box.parentElement.style.opacity = shouldDisable ? 0.6 : 1;
		};

		const selected = Array.from(document.querySelectorAll('#subjectOptions input[type="checkbox"]:checked')).map((b) => b.value);
		const selectedWithTimes = Array.from(document.querySelectorAll('#subjectOptions input[type="checkbox"]:checked')).map((b) => ({
			value: b.value,
			time: b.getAttribute('data-time') || '',
			box: b,
		}));

		const clashNote = document.getElementById('subjectClash');
		if (clashNote) {
			clashNote.style.display = 'none';
			clashNote.textContent = '';
		}
		const timeToSubject = {};
		const selectedTimes = new Set();
		for (const item of selectedWithTimes) {
			if (!item.time) continue;
			if (timeToSubject[item.time]) {
				if (clashNote) {
					clashNote.style.display = '';
					clashNote.textContent = `${timeToSubject[item.time]} and ${item.value} have a time clash (${item.time.replace('-', ' ')}). Please choose only one of them.`;
				}
				break;
			}
			timeToSubject[item.time] = item.value;
			selectedTimes.add(item.time);
		}

		const igcse = getBox('IGCSE Maths (CORE)');
		const gceY11 = getBox('OLVL GCE MathsD (Y11)');
		const combinedY9Y10 = getBox('OLVL Combined Science (Y9/Y10)');
		const combinedY11 = getBox('OLVL Combined Science (Y11)');
		const physics = getBox('OLVL Physics');
		const biologyY9Y10 = getBox('OLVL Biology (Y9/Y10)');
		const biologyY11 = getBox('OLVL Biology (Y11)');
		const chemistryY9Y10 = getBox('OLVL Chemistry (Y9/Y10)');
		const chemistryY11 = getBox('OLVL Chemistry (Y11)');

		const igcseSelected = selected.includes('IGCSE Maths (CORE)');
		const mathHeavySelected = selected.includes('OLVL GCE MathsD (Y11)');
		const separateSciencesSelected =
			selected.includes('OLVL Physics') ||
			selected.includes('OLVL Biology (Y9/Y10)') ||
			selected.includes('OLVL Biology (Y11)') ||
			selected.includes('OLVL Chemistry (Y9/Y10)') ||
			selected.includes('OLVL Chemistry (Y11)');
		const combinedSelected =
			selected.includes('OLVL Combined Science (Y9/Y10)') || selected.includes('OLVL Combined Science (Y11)');

		const allBoxes = document.querySelectorAll('#subjectOptions input[type="checkbox"]');
		allBoxes.forEach((box) => {
			const hiddenByFilter = box.parentElement.style.display === 'none';
			if (box.checked) {
				box.disabled = hiddenByFilter;
				box.parentElement.style.opacity = hiddenByFilter ? 0.6 : 1;
				return;
			}
			const boxTime = box.getAttribute('data-time') || '';
			const hasTimeClash = boxTime && selectedTimes.has(boxTime);

			const isIGCSE = box === igcse;
			const isGCEY11 = box === gceY11;
			const isCombinedY9Y10 = box === combinedY9Y10;
			const isCombinedY11 = box === combinedY11;
			const isPhysics = box === physics;
			const isBiologyY9Y10 = box === biologyY9Y10;
			const isBiologyY11 = box === biologyY11;
			const isChemistryY9Y10 = box === chemistryY9Y10;
			const isChemistryY11 = box === chemistryY11;

			let shouldDisable = hiddenByFilter || hasTimeClash;

			if (isIGCSE) shouldDisable = shouldDisable || mathHeavySelected;
			if (isGCEY11) shouldDisable = shouldDisable || igcseSelected;

			if (isCombinedY9Y10 || isCombinedY11) shouldDisable = shouldDisable || separateSciencesSelected;
			if (isPhysics || isBiologyY9Y10 || isBiologyY11 || isChemistryY9Y10 || isChemistryY11) {
				shouldDisable = shouldDisable || combinedSelected;
			}

			setDisabled(box, shouldDisable);
		});

		updatePriceSummary();
	};

	const updateSubjectVisibility = () => {
		const yearText = document.getElementById('classYear').value || '';
		const allowed = getAllowedCategories(yearText);
		const selectedYearNum = parseInt((yearText.match(/\d+/) || [0])[0], 10);
		const boxes = document.querySelectorAll('#subjectOptions input[type="checkbox"]');
		boxes.forEach((box) => {
			const cats = (box.getAttribute('data-cats') || '').split(',').map((s) => s.trim());
			const excluded = (box.getAttribute('data-exclude-years') || '')
				.split(',')
				.map((s) => parseInt(s.trim(), 10))
				.filter(Boolean);
			const included = (box.getAttribute('data-include-years') || '')
				.split(',')
				.map((s) => parseInt(s.trim(), 10))
				.filter(Boolean);
			const notExcluded = !excluded.includes(selectedYearNum);
			const isIncluded = included.length === 0 || included.includes(selectedYearNum);
			const isAllowed = cats.some((c) => allowed.includes(c)) && notExcluded && isIncluded;
			const label = box.parentElement;
			if (isAllowed) {
				box.disabled = false;
				label.style.display = '';
			} else {
				box.checked = false;
				box.disabled = true;
				label.style.display = 'none';
			}
		});
		updateSubjectConstraints();
	};

	document.getElementById('classYear').addEventListener('change', updateSubjectVisibility);
	window.addEventListener('DOMContentLoaded', () => {
		applyLocalToday(false);
		updateSubjectVisibility();
		updateSubjectConstraints();
	});

	document.getElementById('subjectOptions').addEventListener('change', (e) => {
		if (e.target && e.target.matches('input[type="checkbox"][name="subjects"]')) {
			if (e.target.checked) {
				const newTime = e.target.getAttribute('data-time') || '';
				if (newTime) {
					const other = Array.from(document.querySelectorAll('#subjectOptions input[type="checkbox"]:checked')).find(
						(box) => box !== e.target && (box.getAttribute('data-time') || '') === newTime
					);
					if (other) {
						e.target.checked = false;
						const clashNote = document.getElementById('subjectClash');
						if (clashNote) {
							clashNote.style.display = '';
							clashNote.textContent = `${other.value} and ${e.target.value} have a time clash (${newTime.replace('-', ' ')}). Please choose only one.`;
						}
					}
				}
			}
			updateSubjectConstraints();
		}
	});

	form.addEventListener('submit', async (e) => {
		e.preventDefault();
		message.className = '';
		message.textContent = '';

		if (!form.reportValidity()) {
			message.className = 'error';
			message.textContent = 'Please fill all required fields.';
			return;
		}

		const selectedSubjects = Array.from(document.querySelectorAll('#subjectOptions input[name="subjects"]:checked')).map(
			(i) => i.value
		);
		if (selectedSubjects.length === 0) {
			message.className = 'error';
			message.textContent = 'Please select at least one subject.';
			return;
		}

		setLoading(true);
		message.textContent = 'Submitting your registration…';

		const formData = new FormData(form);
		const payload = {
			name: formData.get('name')?.trim(),
			address: formData.get('address')?.trim(),
			contact: formData.get('contact')?.trim(),
			email: formData.get('email')?.trim(),
			dob: formData.get('dob'),
			ic: formData.get('ic')?.trim(),
			classYear: formData.get('classYear')?.trim(),
			year: toYearCode(formData.get('classYear') || ''),
			school: formData.get('school')?.trim(),
			subjects: selectedSubjects.join(', '),
			parentName: formData.get('parentName')?.trim(),
			parentContact: formData.get('parentContact')?.trim(),
			declarationDate: formData.get('declarationDate'),
		};

		try {
			const response = await fetch(REGISTER_ENDPOINT, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			});

			let result = null;
			const rawText = await response.text();
			try {
				result = rawText ? JSON.parse(rawText) : null;
			} catch {
				result = null;
			}

			if (!response.ok || !result || result.ok !== true) {
				const detail =
					(result && typeof result.error === 'string' && result.error) ||
					(rawText && rawText.slice(0, 180)) ||
					`Submission failed (HTTP ${response.status}).`;
				message.className = 'error';
				message.textContent = detail;
				return;
			}

			if (result.mode === 'sample' && sampleBanner) {
				sampleBanner.hidden = false;
			}

			message.className = 'success';
			if (result.mode === 'sample') {
				message.textContent =
					(typeof result.message === 'string' && result.message) ||
					'Sample mode: registration accepted locally only. It was not sent to Google.';
			} else {
				message.textContent =
					(typeof result.message === 'string' && result.message) ||
					'Thank you! Your registration has been received. Please visit Bright Tuition Centre to complete Policy and Registration form signing.';
			}
			form.reset();
			applyLocalToday(true);
		} catch (err) {
			console.error('Network error:', err);
			message.className = 'error';
			message.textContent =
				'Could not reach the registration server. Please check your connection and try again, or visit the centre.';
		} finally {
			setLoading(false);
			updateSubjectVisibility();
		}
	});

	// Scripts load at end of body; still refresh subject filters once.
	updateSubjectVisibility();
})();
