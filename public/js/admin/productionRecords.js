
document.addEventListener('DOMContentLoaded', () => {

    const recordsList = document.getElementById('production-records-list');
    const messageElement = document.getElementById('production-records-message');
    const totalElement = document.getElementById('production-total');
    const countElement = document.getElementById('production-count');
    const pageInfoElement = document.getElementById('production-page-info');

    const previousButton = document.getElementById('production-previous-button');
    const nextButton = document.getElementById('production-next-button');

    if (!recordsList) return;

    let currentPage = 1;
    const pageLimit = 20;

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

        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) {
            return 'Fecha no disponible';
        }

        return date.toLocaleString('es-MX', {
            dateStyle: 'medium',
            timeStyle: 'short'
        });
    }

    function createRecordCard(record) {
        const card = document.createElement('div');
        card.className = 'white-card';

        const header = document.createElement('div');
        header.className = 'flex-between';
        header.style.marginBottom = '0.35rem';

        const recordId = document.createElement('span');
        recordId.style.color = 'var(--truffle-trouble)';
        recordId.style.fontWeight = '700';
        recordId.style.fontSize = '0.85rem';
        recordId.textContent = `PR-${record.id}`;

        const quantity = document.createElement('span');
        quantity.style.fontWeight = '700';
        quantity.style.fontSize = '0.95rem';
        quantity.textContent =
            `${Number(record.quantity).toLocaleString('es-MX')} tarimas`;

        header.append(recordId, quantity);

        const palletName = document.createElement('h4');
        palletName.style.fontSize = '1rem';
        palletName.style.marginBottom = '0.5rem';
        palletName.textContent = record.palletTypeName;

        const details = document.createElement('div');
        details.className = 'flex-between';

        const information = document.createElement('div');
        information.style.fontSize = '0.8rem';
        information.style.color = 'var(--text-muted)';

        const worker = document.createElement('p');
        worker.textContent = `Usuario: ${record.workerName}`;

        const username = document.createElement('p');
        username.textContent = `Cuenta: ${record.username}`;

        const date = document.createElement('p');
        date.textContent = `Producción: ${formatDate(record.occurredAt)}`;

        information.append(worker, username, date);

        const status = document.createElement('span');
        status.className = 'pill pill-green';
        status.textContent = 'Registrado';

        details.append(information, status);

        card.append(header, palletName, details);

        return card;
    }

    async function loadProductionRecords() {
        hideMessage();

        recordsList.replaceChildren();

        const loading = document.createElement('div');
        loading.className = 'white-card';
        loading.textContent = 'Cargando registros...';

        recordsList.appendChild(loading);

        previousButton.disabled = true;
        nextButton.disabled = true;

        try {
            const response = await fetch(
                `/api/production/records?page=${currentPage}&limit=${pageLimit}`,
                {
                    method: 'GET',
                    credentials: 'same-origin'
                }
            );

            if (response.status === 401 || response.status === 403) {
                window.location.href = '/';
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || 'No se pudieron consultar los registros.'
                );
            }

            recordsList.replaceChildren();

            const records = data.records || [];
            const pagination = data.pagination;

            totalElement.textContent =
                Number(pagination.total).toLocaleString('es-MX');

            countElement.textContent =
                `${records.length} resultados`;

            pageInfoElement.textContent =
                `Página ${pagination.page} de ${pagination.totalPages || 1}`;

            if (records.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'white-card';
                empty.textContent = 'Todavía no hay registros de producción.';

                recordsList.appendChild(empty);
            } else {
                records.forEach(record => {
                    recordsList.appendChild(createRecordCard(record));
                });
            }

            previousButton.disabled = pagination.page <= 1;
            nextButton.disabled =
                pagination.page >= pagination.totalPages;

        } catch (error) {
            console.error('Error loading production records:', error);

            recordsList.replaceChildren();

            const errorCard = document.createElement('div');
            errorCard.className = 'white-card';
            errorCard.textContent =
                'No fue posible cargar el historial de producción.';

            recordsList.appendChild(errorCard);

            showMessage(error.message);
        }
    }

    previousButton.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            loadProductionRecords();
        }
    });

    nextButton.addEventListener('click', () => {
        currentPage++;
        loadProductionRecords();
    });
    // Actualizar historial cuando se registra nueva producción.
    window.addEventListener('production:registered', () => {
        currentPage = 1;
        loadProductionRecords();
    });
    loadProductionRecords();
});
