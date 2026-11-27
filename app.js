document.addEventListener('DOMContentLoaded', function () {

    // =========================================================================
    // 1. SPEICHER-SCHLÜSSEL & STANDARD-PROFIL INITIALISIEREN
    // =========================================================================
    const STORAGE_KEYS = {
        PROFILE: 'stallApp_profile',
        ENTRIES: 'stallTagebuchEntries', // Beibehalten für Kompatibilität mit alten Einträgen
        PLANS: 'stallApp_plans'
    };

    const MAX_HORSES = 4;

    // Standard-Profil, falls die App zum ersten Mal geöffnet wird
    const defaultProfile = {
        ownerName: '',
        colorMode: 'horse', // 'horse' oder 'category'
        categoryColors: {
            training: '#3b82f6',
            feed: '#f59e0b',
            health: '#ef4444'
        },
        horses: [
            { id: 'horse-default-1', name: 'Mein Pferd', color: '#10b981' }
        ]
    };

    function loadJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (err) {
            return fallback;
        }
    }

    let profile = loadJSON(STORAGE_KEYS.PROFILE, defaultProfile);
    if (!profile.horses || profile.horses.length === 0) {
        profile.horses = defaultProfile.horses;
    }
    if (!profile.categoryColors) {
        profile.categoryColors = defaultProfile.categoryColors;
    }

    let entries = loadJSON(STORAGE_KEYS.ENTRIES, []);
    let plannedTrainings = loadJSON(STORAGE_KEYS.PLANS, []);

    // Migration: Falls ältere Einträge noch keine horseId haben, erstem Pferd zuordnen
    let migrated = false;
    entries.forEach(function (entry) {
        if (!entry.horseId) {
            entry.horseId = profile.horses[0].id;
            migrated = true;
        }
    });
    if (migrated) {
        localStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(entries));
    }

    // Aktueller Kalender-Zustand (startet im heutigen Monat)
    const today = new Date();
    let currentCalYear = today.getFullYear();
    let currentCalMonth = today.getMonth(); // 0 = Januar ... 11 = Dezember
    let selectedCalDate = formatDateISO(today);

    // =========================================================================
    // 2. DOM-ELEMENTE REFERENZIEREN
    // =========================================================================
    const profileBadge = document.getElementById('profile-badge');
    const activeHorseSelect = document.getElementById('active-horse-select');
    const dateInput = document.getElementById('entry-date');

    const filterHorseSelect = document.getElementById('filter-horse');
    const filterCategorySelect = document.getElementById('filter-category');
    const entriesList = document.getElementById('entries-list');

    // Kalender-Elemente
    const calHorseFilter = document.getElementById('cal-horse-filter');
    const calPrevBtn = document.getElementById('cal-prev-month');
    const calNextBtn = document.getElementById('cal-next-month');
    const calMonthLabel = document.getElementById('cal-month-label');
    const calendarGrid = document.getElementById('calendar-grid');
    const calendarDayDetails = document.getElementById('calendar-day-details');

    // Wochenplan-Elemente
    const formPlan = document.getElementById('form-plan');
    const planHorseSelect = document.getElementById('plan-horse');
    const planDateInput = document.getElementById('plan-date');
    const plannedList = document.getElementById('planned-list');
    const btnExportIcs = document.getElementById('btn-export-ics');

    // Profil-Elemente
    const formProfileSettings = document.getElementById('form-profile-settings');
    const profileNameInput = document.getElementById('profile-name');
    const colorModeRadios = document.querySelectorAll('input[name="color-mode"]');
    const categoryColorsBox = document.getElementById('category-colors-box');
    const colorTrainingInput = document.getElementById('color-training');
    const colorFeedInput = document.getElementById('color-feed');
    const colorHealthInput = document.getElementById('color-health');
    const horsesList = document.getElementById('horses-list');
    const horseCountSpan = document.getElementById('horse-count');
    const formAddHorse = document.getElementById('form-add-horse');
    const newHorseNameInput = document.getElementById('new-horse-name');
    const newHorseColorInput = document.getElementById('new-horse-color');
    const horseLimitHint = document.getElementById('horse-limit-hint');

    // Standard-Daten vorbelegen (Heute für Tagebuch, Morgen für Wochenplan)
    dateInput.value = formatDateISO(today);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    planDateInput.value = formatDateISO(tomorrow);

    // =========================================================================
    // 3. HILFSFUNKTIONEN (DATUM, FARBEN, ESCAPING, SPEICHERN)
    // =========================================================================
    function formatDateISO(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return y + '-' + m + '-' + d;
    }

    function formatDateGerman(isoDate) {
        if (!isoDate) return '';
        const parts = isoDate.split('-');
        return parts[2] + '.' + parts[1] + '.' + parts[0];
    }

    // Schützt vor fehlerhafter HTML-Darstellung bei Sonderzeichen in Nutzereingaben
    function escapeHtml(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getHorseById(horseId) {
        for (let i = 0; i < profile.horses.length; i++) {
            if (profile.horses[i].id === horseId) {
                return profile.horses[i];
            }
        }
        return { id: horseId, name: 'Gelöschtes Pferd', color: '#64748b' };
    }

    // Zentrale Farblogik: Entscheidet je nach Profil-Einstellung zwischen Pferde- oder Funktionsfarbe
    function getDisplayColor(horseId, category) {
        if (profile.colorMode === 'category') {
            return profile.categoryColors[category] || '#10b981';
        }
        return getHorseById(horseId).color;
    }

    function saveProfile() {
        localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(profile));
    }

    function saveEntries() {
        entries.sort(function (a, b) {
            return new Date(b.date) - new Date(a.date);
        });
        localStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(entries));
    }

    function savePlans() {
        plannedTrainings.sort(function (a, b) {
            return (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time);
        });
        localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plannedTrainings));
    }

    function getValidDate() {
        const selectedDate = dateInput.value;
        if (!selectedDate) {
            alert('Bitte wähle oben im Kopfbereich zuerst ein gültiges Datum aus.');
            dateInput.focus();
            return null;
        }
        return selectedDate;
    }

    // =========================================================================
    // 4. TAB-NAVIGATION (Single-Page-Umschalter)
    // =========================================================================
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabSections = document.querySelectorAll('.tab-section');

    tabButtons.forEach(function (button) {
        button.addEventListener('click', function () {
            tabButtons.forEach(function (btn) { btn.classList.remove('active'); });
            tabSections.forEach(function (sec) { sec.classList.remove('active'); });

            button.classList.add('active');
            const targetId = button.getAttribute('data-target');
            const targetSection = document.getElementById(targetId);
            if (targetSection) {
                targetSection.classList.add('active');
            }

            // Kalender beim Öffnen immer frisch rendern
            if (targetId === 'sec-calendar') {
                renderCalendar();
            }
        });
    });

    // =========================================================================
    // 5. PROFIL, PFERDEVERWALTUNG (MAX. 4) & FARBMODUS
    // =========================================================================
    function syncAllHorseDropdowns() {
        const prevActive = activeHorseSelect.value;
        const prevLogFilter = filterHorseSelect.value;
        const prevCalFilter = calHorseFilter.value;
        const prevPlanHorse = planHorseSelect.value;

        // 1. Header-Auswahl & Wochenplan-Auswahl (nur echte Pferde)
        activeHorseSelect.innerHTML = '';
        planHorseSelect.innerHTML = '';

        // 2. Filter-Dropdowns (mit "Alle Pferde")
        filterHorseSelect.innerHTML = '<option value="all">Alle Pferde</option>';
        calHorseFilter.innerHTML = '<option value="all">Alle Pferde</option>';

        profile.horses.forEach(function (horse) {
            const optActive = document.createElement('option');
            optActive.value = horse.id;
            optActive.textContent = horse.name;
            activeHorseSelect.appendChild(optActive);

            const optPlan = document.createElement('option');
            optPlan.value = horse.id;
            optPlan.textContent = horse.name;
            planHorseSelect.appendChild(optPlan);

            const optFilter = document.createElement('option');
            optFilter.value = horse.id;
            optFilter.textContent = horse.name;
            filterHorseSelect.appendChild(optFilter);

            const optCal = document.createElement('option');
            optCal.value = horse.id;
            optCal.textContent = horse.name;
            calHorseFilter.appendChild(optCal);
        });

        // Vorherige Auswahl wiederherstellen, falls das Pferd noch existiert
        if (profile.horses.some(function (h) { return h.id === prevActive; })) {
            activeHorseSelect.value = prevActive;
        }
        if (profile.horses.some(function (h) { return h.id === prevPlanHorse; })) {
            planHorseSelect.value = prevPlanHorse;
        }
        if (prevLogFilter === 'all' || profile.horses.some(function (h) { return h.id === prevLogFilter; })) {
            filterHorseSelect.value = prevLogFilter;
        }
        if (prevCalFilter === 'all' || profile.horses.some(function (h) { return h.id === prevCalFilter; })) {
            calHorseFilter.value = prevCalFilter;
        }
    }

    function renderProfileUI() {
        profileBadge.textContent = profile.ownerName ? '👤 ' + profile.ownerName : '';
        profileNameInput.value = profile.ownerName || '';

        // Farbmodus-Radios setzen
        colorModeRadios.forEach(function (radio) {
            radio.checked = (radio.value === profile.colorMode);
        });

        // Funktionsfarben-Box je nach Auswahl zeigen oder verstecken
        if (profile.colorMode === 'category') {
            categoryColorsBox.classList.remove('hidden');
        } else {
            categoryColorsBox.classList.add('hidden');
        }

        colorTrainingInput.value = profile.categoryColors.training;
        colorFeedInput.value = profile.categoryColors.feed;
        colorHealthInput.value = profile.categoryColors.health;

        // Pferdeliste rendern
        horseCountSpan.textContent = String(profile.horses.length);
        horsesList.innerHTML = '';

        profile.horses.forEach(function (horse) {
            const item = document.createElement('div');
            item.className = 'horse-item';

            item.innerHTML =
                '<div class="horse-item-left">' +
                    '<span class="horse-color-dot" style="background-color:' + escapeHtml(horse.color) + '"></span>' +
                    '<span class="horse-name-text">' + escapeHtml(horse.name) + '</span>' +
                '</div>' +
                '<div class="horse-item-actions">' +
                    '<input type="color" class="edit-horse-color" value="' + escapeHtml(horse.color) + '" title="Farbe ändern">' +
                    '<button type="button" class="btn-icon delete" title="Pferd entfernen">🗑️</button>' +
                '</div>';

            // Direktes Ändern der Pferdefarbe
            const colorPicker = item.querySelector('.edit-horse-color');
            colorPicker.addEventListener('change', function () {
                horse.color = colorPicker.value;
                saveProfile();
                renderAllViews();
            });

            // Pferd löschen (mindestens 1 Pferd muss bleiben)
            const delBtn = item.querySelector('.delete');
            delBtn.addEventListener('click', function () {
                if (profile.horses.length <= 1) {
                    alert('Mindestens ein Pferd muss im Profil gespeichert bleiben.');
                    return;
                }
                const confirmed = confirm('Soll "' + horse.name + '" wirklich aus dem Profil entfernt werden?');
                if (!confirmed) return;

                profile.horses = profile.horses.filter(function (h) { return h.id !== horse.id; });
                saveProfile();
                syncAllHorseDropdowns();
                renderAllViews();
            });

            horsesList.appendChild(item);
        });

        // Formular sperren, wenn 4 Pferde erreicht sind
        if (profile.horses.length >= MAX_HORSES) {
            formAddHorse.classList.add('hidden');
            horseLimitHint.classList.remove('hidden');
        } else {
            formAddHorse.classList.remove('hidden');
            horseLimitHint.classList.add('hidden');
        }
    }

    // Live-Umschalten der Funktionsfarben-Box beim Anklicken der Radiobuttons
    colorModeRadios.forEach(function (radio) {
        radio.addEventListener('change', function () {
            if (radio.value === 'category' && radio.checked) {
                categoryColorsBox.classList.remove('hidden');
            } else {
                categoryColorsBox.classList.add('hidden');
            }
        });
    });

    // Profil & Farbmodus speichern
    formProfileSettings.addEventListener('submit', function (event) {
        event.preventDefault();
        profile.ownerName = profileNameInput.value.trim();

        colorModeRadios.forEach(function (radio) {
            if (radio.checked) {
                profile.colorMode = radio.value;
            }
        });

        profile.categoryColors.training = colorTrainingInput.value;
        profile.categoryColors.feed = colorFeedInput.value;
        profile.categoryColors.health = colorHealthInput.value;

        saveProfile();
        renderAllViews();
        alert('Profil und Farbeinstellungen wurden gespeichert!');
    });

    // Neues Pferd hinzufügen (bis max. 4)
    formAddHorse.addEventListener('submit', function (event) {
        event.preventDefault();

        if (profile.horses.length >= MAX_HORSES) {
            alert('Es können maximal 4 Pferde im Profil gespeichert werden.');
            return;
        }

        const horseName = newHorseNameInput.value.trim();
        const horseColor = newHorseColorInput.value;

        if (horseName.length < 2) {
            alert('Bitte gib einen Namen mit mindestens 2 Buchstaben ein.');
            return;
        }

        const newHorse = {
            id: 'horse-' + Date.now(),
            name: horseName,
            color: horseColor
        };

        profile.horses.push(newHorse);
        saveProfile();

        // Standardfarbe für das nächste Pferd leicht variieren
        const presetColors = ['#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6'];
        newHorseColorInput.value = presetColors[profile.horses.length % presetColors.length];
        newHorseNameInput.value = '';

        syncAllHorseDropdowns();
        activeHorseSelect.value = newHorse.id;
        renderAllViews();
    });

    // =========================================================================
    // 6. FORMULARE: TRAINING, FUTTER, GESUNDHEIT
    // =========================================================================
    document.getElementById('form-training').addEventListener('submit', function (event) {
        event.preventDefault();

        const date = getValidDate();
        if (!date) return;

        const horseId = activeHorseSelect.value;
        const sportType = document.getElementById('sport-type').value;
        const duration = parseInt(document.getElementById('sport-duration').value, 10);
        const intensity = document.getElementById('sport-intensity').value;
        const mood = document.getElementById('horse-mood').value;
        const notes = document.getElementById('sport-notes').value.trim();

        if (isNaN(duration) || duration < 5 || duration > 300) {
            alert('Bitte gib eine realistische Trainingsdauer zwischen 5 und 300 Minuten ein.');
            return;
        }

        const factor = intensity === 'Hoch' ? 3 : (intensity === 'Mittel' ? 2 : 1);
        const workloadScore = duration * factor;

        let detailsText = 'Pferd war: ' + mood + ' | Belastungs-Score: ' + workloadScore + ' Pkt.';
        if (notes !== '') {
            detailsText += ' — Notiz: ' + notes;
        }

        entries.push({
            id: Date.now(),
            horseId: horseId,
            category: 'training',
            badgeText: '🏇 Training',
            sportType: sportType,
            duration: duration,
            date: date,
            title: sportType + ' (' + duration + ' Min. • Intensität: ' + intensity + ')',
            details: detailsText
        });

        saveEntries();
        renderAllViews();
        event.target.reset();
    });

    document.getElementById('form-feed').addEventListener('submit', function (event) {
        event.preventDefault();

        const date = getValidDate();
        if (!date) return;

        const horseId = activeHorseSelect.value;
        const feedType = document.getElementById('feed-type').value.trim();
        const weight = parseFloat(document.getElementById('feed-weight').value);
        const unit = document.getElementById('feed-unit').value;

        if (feedType.length < 2) {
            alert('Bitte gib eine gültige Futterart ein.');
            return;
        }
        if (isNaN(weight) || weight <= 0 || weight > 100) {
            alert('Bitte gib eine gültige Futtermenge größer als 0 ein.');
            return;
        }

        const weightInGrams = (unit === 'kg') ? Math.round(weight * 1000) : Math.round(weight);

        entries.push({
            id: Date.now(),
            horseId: horseId,
            category: 'feed',
            badgeText: '🌾 Futter',
            date: date,
            title: feedType + ': ' + weight + ' ' + unit,
            details: 'Tagesration entspricht exakt ' + weightInGrams + ' g.'
        });

        saveEntries();
        renderAllViews();
        event.target.reset();
    });

    document.getElementById('form-health').addEventListener('submit', function (event) {
        event.preventDefault();

        const date = getValidDate();
        if (!date) return;

        const horseId = activeHorseSelect.value;
        const healthCategory = document.getElementById('health-category').value;
        const details = document.getElementById('health-details').value.trim();

        if (details.length < 3) {
            alert('Bitte beschreibe den Befund oder das Medikament etwas genauer.');
            return;
        }

        entries.push({
            id: Date.now(),
            horseId: horseId,
            category: 'health',
            badgeText: '🩺 Gesundheit',
            date: date,
            title: healthCategory,
            details: details
        });

        saveEntries();
        renderAllViews();
        event.target.reset();
    });

    // =========================================================================
    // 7. TRAININGSKALENDER (MONATSANSICHT & TAGESDETAILS)
    // =========================================================================
    const monthNames = [
        'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
        'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
    ];

    calPrevBtn.addEventListener('click', function () {
        currentCalMonth--;
        if (currentCalMonth < 0) {
            currentCalMonth = 11;
            currentCalYear--;
        }
        renderCalendar();
    });

    calNextBtn.addEventListener('click', function () {
        currentCalMonth++;
        if (currentCalMonth > 11) {
            currentCalMonth = 0;
            currentCalYear++;
        }
        renderCalendar();
    });

    calHorseFilter.addEventListener('change', renderCalendar);

    function renderCalendar() {
        calMonthLabel.textContent = monthNames[currentCalMonth] + ' ' + currentCalYear;
        calendarGrid.innerHTML = '';

        const horseFilter = calHorseFilter.value;
        const todayISO = formatDateISO(new Date());

        // Erster Tag des Monats & Anzahl Tage bestimmen
        const firstDayOfMonth = new Date(currentCalYear, currentCalMonth, 1);
        const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();

        // JS getDay() startet Sonntag=0 -> Umrechnung auf Montag=0 ... Sonntag=6
        const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

        // Leere Platzhalter vor dem 1. Tag des Monats
        for (let i = 0; i < startOffset; i++) {
            const emptyCell = document.createElement('div');
            emptyCell.className = 'cal-day empty';
            calendarGrid.appendChild(emptyCell);
        }

        // Alle Tage des Monats aufbauen
        for (let day = 1; day <= daysInMonth; day++) {
            const cellDate = new Date(currentCalYear, currentCalMonth, day);
            const dateISO = formatDateISO(cellDate);

            const cell = document.createElement('div');
            cell.className = 'cal-day';
            if (dateISO === todayISO) cell.classList.add('today');
            if (dateISO === selectedCalDate) cell.classList.add('selected');

            // Trainings für diesen Tag filtern
            const dayTrainings = entries.filter(function (e) {
                const matchHorse = (horseFilter === 'all' || e.horseId === horseFilter);
                return e.category === 'training' && e.date === dateISO && matchHorse;
            });

            // Geplante Trainings für diesen Tag filtern
            const dayPlans = plannedTrainings.filter(function (p) {
                const matchHorse = (horseFilter === 'all' || p.horseId === horseFilter);
                return p.date === dateISO && matchHorse;
            });

            let markersHtml = '';
            dayTrainings.forEach(function (t) {
                const col = getDisplayColor(t.horseId, 'training');
                const label = t.sportType || 'Training';
                markersHtml += '<div class="cal-marker" style="background-color:' + escapeHtml(col) + '">' + escapeHtml(label) + '</div>';
            });

            dayPlans.forEach(function (p) {
                const col = getDisplayColor(p.horseId, 'training');
                markersHtml += '<div class="cal-marker planned" style="border-color:' + escapeHtml(col) + '">🗓️ ' + escapeHtml(p.sportType) + '</div>';
            });

            cell.innerHTML =
                '<div class="cal-day-num">' + day + '</div>' +
                '<div class="cal-dots">' + markersHtml + '</div>';

            cell.addEventListener('click', function () {
                selectedCalDate = dateISO;
                renderCalendar();
            });

            calendarGrid.appendChild(cell);
        }

        renderCalendarDayDetails(selectedCalDate, horseFilter);
    }

    function renderCalendarDayDetails(dateISO, horseFilter) {
        const dayTrainings = entries.filter(function (e) {
            const matchHorse = (horseFilter === 'all' || e.horseId === horseFilter);
            return e.category === 'training' && e.date === dateISO && matchHorse;
        });

        const dayPlans = plannedTrainings.filter(function (p) {
            const matchHorse = (horseFilter === 'all' || p.horseId === horseFilter);
            return p.date === dateISO && matchHorse;
        });

        let html = '<h4>Trainings am ' + formatDateGerman(dateISO) + '</h4>';

        if (dayTrainings.length === 0 && dayPlans.length === 0) {
            html += '<p class="empty-state">Für diesen Tag sind keine Trainings eingetragen oder geplant.</p>';
            calendarDayDetails.innerHTML = html;
            return;
        }

        html += '<div class="entries-container">';

        dayTrainings.forEach(function (t) {
            const horse = getHorseById(t.horseId);
            const borderColor = getDisplayColor(t.horseId, 'training');
            html +=
                '<div class="entry-card" style="border-left-color:' + escapeHtml(borderColor) + '">' +
                    '<div class="entry-content">' +
                        '<div class="entry-header">' +
                            '<span class="entry-badge">✅ Absolviert</span>' +
                            '<span class="horse-pill"><span class="horse-color-dot" style="background-color:' + escapeHtml(horse.color) + '"></span>' + escapeHtml(horse.name) + '</span>' +
                        '</div>' +
                        '<div class="entry-title">' + escapeHtml(t.title) + '</div>' +
                        '<div class="entry-details">' + escapeHtml(t.details) + '</div>' +
                    '</div>' +
                '</div>';
        });

        dayPlans.forEach(function (p) {
            const horse = getHorseById(p.horseId);
            const borderColor = getDisplayColor(p.horseId, 'training');
            html +=
                '<div class="entry-card" style="border-left-color:' + escapeHtml(borderColor) + '; border-left-style: dashed;">' +
                    '<div class="entry-content">' +
                        '<div class="entry-header">' +
                            '<span class="entry-badge">🗓️ Geplant (' + escapeHtml(p.time) + ' Uhr)</span>' +
                            '<span class="horse-pill"><span class="horse-color-dot" style="background-color:' + escapeHtml(horse.color) + '"></span>' + escapeHtml(horse.name) + '</span>' +
                        '</div>' +
                        '<div class="entry-title">' + escapeHtml(p.sportType) + ' (' + p.duration + ' Min.)</div>' +
                        '<div class="entry-details">' + (p.notes ? escapeHtml(p.notes) : 'Kein besonderes Trainingsziel hinterlegt.') + '</div>' +
                    '</div>' +
                '</div>';
        });

        html += '</div>';
        calendarDayDetails.innerHTML = html;
    }

    // =========================================================================
    // 8. WOCHENPLANER & .ICS KALENDERDATEI-EXPORT
    // =========================================================================
    formPlan.addEventListener('submit', function (event) {
        event.preventDefault();

        const horseId = planHorseSelect.value;
        const sportType = document.getElementById('plan-sport').value;
        const date = planDateInput.value;
        const time = document.getElementById('plan-time').value;
        const duration = parseInt(document.getElementById('plan-duration').value, 10);
        const notes = document.getElementById('plan-notes').value.trim();

        if (!date || !time) {
            alert('Bitte wähle Datum und Uhrzeit für das geplante Training aus.');
            return;
        }
        if (isNaN(duration) || duration < 10 || duration > 240) {
            alert('Bitte gib eine Dauer zwischen 10 und 240 Minuten ein.');
            return;
        }

        plannedTrainings.push({
            id: Date.now(),
            horseId: horseId,
            sportType: sportType,
            date: date,
            time: time,
            duration: duration,
            notes: notes
        });

        savePlans();
        renderAllViews();
        document.getElementById('plan-notes').value = '';
    });

    function renderPlannedTrainings() {
        plannedList.innerHTML = '';

        if (plannedTrainings.length === 0) {
            plannedList.innerHTML = '<p class="empty-state">Noch keine Trainings für die kommende Woche eingeplant.</p>';
            return;
        }

        plannedTrainings.forEach(function (plan) {
            const horse = getHorseById(plan.horseId);
            const borderColor = getDisplayColor(plan.horseId, 'training');

            const card = document.createElement('div');
            card.className = 'entry-card';
            card.style.borderLeftColor = borderColor;
            card.style.borderLeftStyle = 'dashed';

            card.innerHTML =
                '<div class="entry-content">' +
                    '<div class="entry-header">' +
                        '<span class="entry-badge">🗓️ ' + formatDateGerman(plan.date) + ' • ' + escapeHtml(plan.time) + ' Uhr</span>' +
                        '<span class="horse-pill"><span class="horse-color-dot" style="background-color:' + escapeHtml(horse.color) + '"></span>' + escapeHtml(horse.name) + '</span>' +
                    '</div>' +
                    '<div class="entry-title">' + escapeHtml(plan.sportType) + ' (' + plan.duration + ' Min.)</div>' +
                    '<div class="entry-details">' + (plan.notes ? escapeHtml(plan.notes) : 'Keine Notiz') + '</div>' +
                '</div>' +
                '<div class="card-actions">' +
                    '<button type="button" class="btn-icon export-single" title="Diesen Termin als .ics laden">📥</button>' +
                    '<button type="button" class="btn-icon delete" title="Geplantes Training löschen">🗑️</button>' +
                '</div>';

            // Einzelnen Termin exportieren
            card.querySelector('.export-single').addEventListener('click', function () {
                downloadIcsFile([plan], 'training-' + plan.date + '.ics');
            });

            // Termin löschen
            card.querySelector('.delete').addEventListener('click', function () {
                plannedTrainings = plannedTrainings.filter(function (p) { return p.id !== plan.id; });
                savePlans();
                renderAllViews();
            });

            plannedList.appendChild(card);
        });
    }

    // Export-Button für alle geplanten Trainings auf einmal
    btnExportIcs.addEventListener('click', function () {
        if (plannedTrainings.length === 0) {
            alert('Es sind aktuell keine geplanten Trainings zum Exportieren vorhanden.');
            return;
        }
        downloadIcsFile(plannedTrainings, 'stall-wochenplan.ics');
    });

    // Hilfsfunktion: Erzeugt eine RFC-5545-konforme .ics Kalenderdatei
    function formatIcsLocalDateTime(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        const hh = String(dateObj.getHours()).padStart(2, '0');
        const mm = String(dateObj.getMinutes()).padStart(2, '0');
        return y + m + d + 'T' + hh + mm + '00';
    }

    function escapeIcsText(str) {
        return String(str || '')
            .replace(/\\/g, '\\\\')
            .replace(/;/g, '\\;')
            .replace(/,/g, '\\,')
            .replace(/\n/g, '\\n');
    }

    function downloadIcsFile(plansArray, filename) {
        const lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Stall-Tagebuch//DE',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH'
        ];

        const stamp = formatIcsLocalDateTime(new Date());

        plansArray.forEach(function (plan) {
            const horse = getHorseById(plan.horseId);
            const dateParts = plan.date.split('-');
            const timeParts = plan.time.split(':');

            const startDate = new Date(
                parseInt(dateParts[0], 10),
                parseInt(dateParts[1], 10) - 1,
                parseInt(dateParts[2], 10),
                parseInt(timeParts[0], 10),
                parseInt(timeParts[1], 10)
            );
            const endDate = new Date(startDate.getTime() + plan.duration * 60000);

            const summary = '🏇 ' + plan.sportType + ' (' + horse.name + ')';
            const description = 'Geplantes Training mit ' + horse.name + ' (' + plan.duration + ' Min.)' +
                (plan.notes ? ' - Notiz: ' + plan.notes : '');

            lines.push('BEGIN:VEVENT');
            lines.push('UID:stallplan-' + plan.id + '@stalltagebuch.local');
            lines.push('DTSTAMP:' + stamp);
            lines.push('DTSTART:' + formatIcsLocalDateTime(startDate));
            lines.push('DTEND:' + formatIcsLocalDateTime(endDate));
            lines.push('SUMMARY:' + escapeIcsText(summary));
            lines.push('DESCRIPTION:' + escapeIcsText(description));
            lines.push('END:VEVENT');
        });

        lines.push('END:VCALENDAR');

        // CRLF-Zeilenumbrüche (\r\n) sind für Outlook & Apple Kalender wichtig
        const icsContent = lines.join('\r\n');
        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    // =========================================================================
    // 9. LOGBUCH ANZEIGEN, FILTERN & LÖSCHEN
    // =========================================================================
    filterHorseSelect.addEventListener('change', renderEntries);
    filterCategorySelect.addEventListener('change', renderEntries);

    function renderEntries() {
        const selectedHorse = filterHorseSelect.value;
        const selectedCategory = filterCategorySelect.value;

        const filteredEntries = entries.filter(function (entry) {
            const matchHorse = (selectedHorse === 'all' || entry.horseId === selectedHorse);
            const matchCat = (selectedCategory === 'all' || entry.category === selectedCategory);
            return matchHorse && matchCat;
        });

        entriesList.innerHTML = '';

        if (filteredEntries.length === 0) {
            entriesList.innerHTML = '<p class="empty-state">Keine Einträge für diese Auswahl vorhanden.</p>';
            return;
        }

        filteredEntries.forEach(function (entry) {
            const horse = getHorseById(entry.horseId);
            const accentColor = getDisplayColor(entry.horseId, entry.category);

            const card = document.createElement('div');
            card.className = 'entry-card';
            card.style.borderLeftColor = accentColor;

            card.innerHTML =
                '<div class="entry-content">' +
                    '<div class="entry-header">' +
                        '<span class="entry-badge">' + escapeHtml(entry.badgeText) + '</span>' +
                        '<span class="horse-pill"><span class="horse-color-dot" style="background-color:' + escapeHtml(horse.color) + '"></span>' + escapeHtml(horse.name) + '</span>' +
                        '<span class="entry-date">' + formatDateGerman(entry.date) + '</span>' +
                    '</div>' +
                    '<div class="entry-title">' + escapeHtml(entry.title) + '</div>' +
                    '<div class="entry-details">' + escapeHtml(entry.details) + '</div>' +
                '</div>' +
                '<div class="card-actions">' +
                    '<button type="button" class="btn-icon delete" title="Eintrag löschen">🗑️</button>' +
                '</div>';

            card.querySelector('.delete').addEventListener('click', function () {
                entries = entries.filter(function (item) { return item.id !== entry.id; });
                saveEntries();
                renderAllViews();
            });

            entriesList.appendChild(card);
        });
    }

    // =========================================================================
    // 10. INITIALER START DER APP
    // =========================================================================
    function renderAllViews() {
        renderProfileUI();
        renderEntries();
        renderPlannedTrainings();
        renderCalendar();
    }

    syncAllHorseDropdowns();
    renderAllViews();
});// =========================================================================
// 11. PROGRESSIVE WEB APP (Service Worker für Offline-Betrieb registrieren)
// =========================================================================
if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js')
            .then(function () {
                console.log('Stall-Tagebuch Offline-Modus aktiv.');
            })
            .catch(function (err) {
                console.log('Service Worker Registrierung fehlgeschlagen:', err);
            });
    });
}