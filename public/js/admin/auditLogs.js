
document.addEventListener('DOMContentLoaded', () => {

    const eventsList = document.getElementById('audit-events-list');
    const todayCountElement = document.getElementById('audit-today-count');
    const currentDateElement = document.getElementById('audit-current-date');
    const messageElement = document.getElementById('audit-message');
    const paginationInfo = document.getElementById('audit-pagination-info');

    const refreshButton = document.getElementById('refresh-audit-button');
    const previousButton = document.getElementById('audit-previous-button');
    const nextButton = document.getElementById('audit-next-button');

    if (!eventsList) return;

    let currentPage = 1;
    let totalPages = 1;

    const limit = 20;

    function showMessage(message) {
        messageElement.textContent = message;
        messageElement.hidden = false;
    }

    function hideMessage() {
        messageElement.textContent = '';
        messageElement.hidden = true;
    }

    function formatDate(dateValue) {
        if (!dateValue) return 'Fecha no disponible';

        // createdAt viene en formato YYYY-MM-DD HH:mm:ss
        const date = new Date(dateValue.replace(' ', 'T'));

        if (Number.isNaN(date.getTime())) {
            return dateValue;
        }

        return new Intl.DateTimeFormat('es-MX', {
            day: '2-digit',
            month: 'long',
            year: 'numeric'
        }).format(date);
    }

    function formatTime(dateValue) {
        if (!dateValue) return '--:--';

        const date = new Date(dateValue.replace(' ', 'T'));

        if (Number.isNaN(date.getTime())) {
            return '--:--';
        }

        return new Intl.DateTimeFormat('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(date);
    }

    function formatAction(action) {
        const actions = {
            USER_CREATED: 'Usuario creado',
            USER_REACTIVATED: 'Usuario reactivado',
            USER_DEACTIVATED: 'Usuario desactivado'
        };

        return actions[action] || action.replaceAll('_', ' ');
    }

    function formatEntity(entityType) {
        const entities = {
            user: 'User Management',
            production_record: 'Production records',
            inventory_movement: 'Inventory',
            load: 'Loads'
        };

        return entities[entityType] || entityType || 'Sistema';
    }

    function formatSeverity(severity) {
        const labels = {
            normal: 'Normal',
            caution: 'Precaución',
            warning: 'Advertencia',
            danger: 'Crítico'
        };

        return labels[severity] || severity;
    }

    function formatDetails(details) {
        if (!details) return 'Sin detalles adicionales';

        let parsedDetails = details;

        if (typeof details === 'string') {
            try {
                parsedDetails = JSON.parse(details);
            } catch {
                return 'Detalles no disponibles';
            }
        }

        if (typeof parsedDetails !== 'object' || parsedDetails === null) {
            return 'Sin detalles adicionales';
        }

        const entries = Object.entries(parsedDetails);

        if (entries.length === 0) {
            return 'Sin detalles adicionales';
        }

        return entries.map(([key, value]) => {
            const label = key
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, char => char.toUpperCase());

            if (typeof value === 'boolean') {
                value = value ? 'Sí' : 'No';
            }

            if (value === null || value === undefined) {
                value = 'No disponible';
            }

            return `${label}: ${value}`;
        }).join(' · ');
    }

    function createEventCard(event) {
        const card = document.createElement('div');
        card.className = 'white-card';

        card.style.display = 'flex';
        card.style.gap = '1rem';

        const time = document.createElement('span');
        time.style.color = 'var(--truffle-trouble)';
        time.style.fontWeight = '700';
        time.style.fontSize = '0.85rem';
        time.textContent = formatTime(event.createdAt);

        const content = document.createElement('div');
        content.style.minWidth = '0';

        const title = document.createElement('h4');
        title.style.fontSize = '0.95rem';
        title.textContent = formatAction(event.action);

        const actor = document.createElement('p');
        actor.style.fontSize = '0.82rem';
        actor.style.color = 'var(--text-muted)';

        const actorName = event.actorName || 'Usuario no disponible';
        const actorUsername = event.actorUsername
            ? ` (@${event.actorUsername})`
            : '';

        actor.textContent =
            `${actorName}${actorUsername} · ${formatEntity(event.entityType)}`;

        const details = document.createElement('p');
        details.style.fontSize = '0.82rem';
        details.style.color = 'var(--text-muted)';
        details.textContent = formatDetails(event.details);

        const severity = document.createElement('p');
        severity.style.fontSize = '0.78rem';
        severity.style.marginTop = '0.35rem';
        severity.textContent =
            `Severidad: ${formatSeverity(event.severity)}`;

        content.append(title, actor, details, severity);
        card.append(time, content);

        return card;
    }

    async function loadAuditLogs() {
        hideMessage();

        refreshButton.disabled = true;
        refreshButton.textContent = 'Cargando...';

        eventsList.replaceChildren();

        const loadingMessage = document.createElement('div');
        loadingMessage.className = 'white-card';
        loadingMessage.textContent = 'Cargando registros...';

        eventsList.appendChild(loadingMessage);

        try {
            const response = await fetch(
                `/api/admin/audit-logs?page=${currentPage}&limit=${limit}`,
                {
                    method: 'GET',
                    credentials: 'same-origin'
                }
            );

            if (response.status === 401) {
                window.location.replace('/');
                return;
            }

            if (!response.ok) {
                throw new Error('No se pudieron consultar los registros');
            }

            const data = await response.json();

            todayCountElement.textContent = data.todayCount;

            const events = data.events || [];
            const pagination = data.pagination;

            totalPages = pagination.totalPages;

            eventsList.replaceChildren();

            if (events.length === 0) {
                const emptyMessage = document.createElement('div');
                emptyMessage.className = 'white-card';
                emptyMessage.textContent =
                    'No hay registros de auditoría disponibles.';

                eventsList.appendChild(emptyMessage);
            } else {
                let previousDate = null;

                events.forEach(event => {
                    const eventDate = event.createdAt
                        ? event.createdAt.split(' ')[0]
                        : 'unknown';

                    if (eventDate !== previousDate) {
                        const heading = document.createElement('h3');
                        heading.className = 'section-heading';
                        heading.textContent = formatDate(event.createdAt);

                        eventsList.appendChild(heading);
                        previousDate = eventDate;
                    }

                    eventsList.appendChild(createEventCard(event));
                });
            }

            const firstRecord = pagination.total === 0
                ? 0
                : ((currentPage - 1) * limit) + 1;

            const lastRecord = Math.min(
                currentPage * limit,
                pagination.total
            );

            paginationInfo.textContent =
                `Mostrando ${firstRecord}-${lastRecord} de ${pagination.total} eventos`;

            previousButton.disabled = currentPage <= 1;
            nextButton.disabled = currentPage >= totalPages;

            currentDateElement.textContent =
                new Intl.DateTimeFormat('es-MX', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                }).format(new Date());

        } catch (error) {
            console.error('Error loading audit logs:', error);

            eventsList.replaceChildren();
            showMessage('No fue posible cargar los registros de auditoría.');
            paginationInfo.textContent = 'No se pudieron cargar los registros.';

        } finally {
            refreshButton.disabled = false;
            refreshButton.textContent = 'Actualizar ↻';
        }
    }

    refreshButton.addEventListener('click', () => {
        loadAuditLogs();
    });

    previousButton.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            loadAuditLogs();
        }
    });

    nextButton.addEventListener('click', () => {
        if (currentPage < totalPages) {
            currentPage++;
            loadAuditLogs();
        }
    });

    // Actualizar auditoría cuando se registra nueva producción.
    window.addEventListener('production:registered', () => {
        currentPage = 1;
        loadAuditLogs();
    });
    // Cargar registros al entrar en la sección
    loadAuditLogs();

});
