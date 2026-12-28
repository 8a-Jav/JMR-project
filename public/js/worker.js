
document.addEventListener('DOMContentLoaded', () => {

    // ==========================================
    // 01. ELEMENTOS DEL DOM
    // ==========================================

    const form = document.getElementById('production-form');
    const productSelect = document.getElementById('producto');

    const minusButton = document.getElementById('btn-minus');
    const plusButton = document.getElementById('btn-plus');

    const quantityDisplay = document.getElementById('qty-value');
    const summaryProduct = document.getElementById('summary-product');
    const summaryQuantity = document.getElementById('summary-qty');

    const quickButtons = document.querySelectorAll('.quick-btn');

    const submitButton = document.querySelector('.submit-btn');
    const helperText = document.getElementById('helper-text');
    const logoutButton = document.getElementById('logout-button');

    let quantity = 1;
    let isSubmitting = false;

    // Historial personal de producción
    const auditCount = document.getElementById('audit-count');
    const auditList = document.getElementById('audit-list');
    const auditDateHeading = document.getElementById('audit-date-heading');


    // Catálogo de estacas para venta
    const salesTotal = document.getElementById('sales-total');
    const salesProductCount = document.getElementById('sales-product-count');
    const salesTableBody = document.getElementById('sales-table-body');
    const salesMessage = document.getElementById('sales-message');


    // ==========================================
    // 02. UTILIDADES DE INTERFAZ
    // ==========================================

    function showMessage(message, isError = false) {
        helperText.textContent = message;

        helperText.classList.toggle('error', isError);
    }

    function updateQuantity() {
        quantityDisplay.textContent = quantity;
        summaryQuantity.textContent = quantity;
    }

    function updateProductSummary() {
        const selectedOption =
            productSelect.options[productSelect.selectedIndex];

        summaryProduct.textContent =
            productSelect.value
                ? selectedOption.textContent
                : 'Selecciona un producto';
    }

    // ==========================================
    // 03. CONTROL DE CANTIDAD
    // ==========================================

    minusButton.addEventListener('click', () => {
        if (quantity > 1) {
            quantity--;
            updateQuantity();
        }
    });

    plusButton.addEventListener('click', () => {
        if (quantity < 4294967295) {
            quantity++;
            updateQuantity();
        }
    });

    quickButtons.forEach(button => {
        button.addEventListener('click', () => {
            const selectedQuantity = Number(button.dataset.qty);

            if (
                Number.isInteger(selectedQuantity) &&
                selectedQuantity > 0
            ) {
                quantity = selectedQuantity;
                updateQuantity();
            }
        });
    });

    // ==========================================
    // 04. CARGAR TIPOS DE TARIMA
    // ==========================================

    async function loadPalletTypes() {
        try {
            const response = await fetch(
                '/api/inventory/pallet-types',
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
                throw new Error('No fue posible cargar los productos.');
            }

            const data = await response.json();

            productSelect.innerHTML = `
                <option value="" selected disabled>
                    Selecciona un producto
                </option>
            `;

            data.palletTypes.forEach(type => {
                const option = document.createElement('option');

                option.value = type.id;
                option.textContent = type.name;

                productSelect.appendChild(option);
            });

        } catch (error) {
            console.error('Error loading pallet types:', error);
            showMessage('No se pudieron cargar los productos.', true);
        }
    }

    productSelect.addEventListener('change', () => {
        updateProductSummary();

        showMessage('Producto seleccionado. Indica la cantidad.');
    });

    async function loadMyProductionRecords() {

        if (!auditList) return;

        auditList.replaceChildren();

        const loading = document.createElement('li');
        loading.className = 'audit-item';
        loading.textContent = 'Cargando historial...';

        auditList.appendChild(loading);

        try {
            const response = await fetch(
                '/api/production/my-records?page=1&limit=20',
                {
                    method: 'GET',
                    credentials: 'same-origin'
                }
            );

            if (response.status === 401 || response.status === 403) {
                window.location.replace('/');
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || 'No se pudo cargar el historial.'
                );
            }

            const records = data.records || [];
            const pagination = data.pagination;

            auditList.replaceChildren();

            // Total de registros del trabajador.
            auditCount.textContent =
                Number(pagination.total).toLocaleString('es-MX');

            if (records.length === 0) {
                const empty = document.createElement('li');
                empty.className = 'audit-item';
                empty.textContent =
                    'Todavía no tienes registros de producción.';

                auditList.appendChild(empty);

                auditDateHeading.textContent =
                    new Intl.DateTimeFormat('es-MX', {
                        dateStyle: 'medium',
                        timeZone: 'America/Los_Angeles'
                    }).format(new Date());

                return;
            }

            // Encabezado: fecha del registro más reciente.
            auditDateHeading.textContent =
                formatRecordDate(records[0].occurredAt);

            records.forEach(record => {
                auditList.appendChild(createAuditItem(record));
            });

        } catch (error) {
            console.error('Error loading personal production history:', error);

            auditList.replaceChildren();

            const errorItem = document.createElement('li');
            errorItem.className = 'audit-item';
            errorItem.textContent =
                'No fue posible cargar tu historial de producción.';

            auditList.appendChild(errorItem);
        }
    }

    // Interpretar las fechas DATETIME almacenadas en UTC.
    function parseRecordDate(dateValue) {
        if (!dateValue) return null;

        const normalized = dateValue instanceof Date
            ? dateValue.toISOString()
            : String(dateValue).trim().replace(' ', 'T');

        const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized);

        const date = new Date(
            hasTimezone ? normalized : `${normalized}Z`
        );

        return Number.isNaN(date.getTime()) ? null : date;
    }

    function formatRecordDate(dateValue) {
        const date = parseRecordDate(dateValue);

        if (!date) return 'Fecha no disponible';

        return new Intl.DateTimeFormat('es-MX', {
            dateStyle: 'medium',
            timeZone: 'America/Los_Angeles'
        }).format(date);
    }

    function formatRecordTime(dateValue) {
        const date = parseRecordDate(dateValue);

        if (!date) return '--:--';

        return new Intl.DateTimeFormat('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'America/Los_Angeles'
        }).format(date);
    }

    function createAuditItem(record) {

        const item = document.createElement('li');
        item.className = 'audit-item';

        // Hora
        const timeContainer = document.createElement('div');
        timeContainer.className = 'audit-time';

        const timeIcon = document.createElement('span');
        timeIcon.textContent = '◷';
        timeIcon.setAttribute('aria-hidden', 'true');

        const time = document.createElement('time');
        const parsedDate = parseRecordDate(record.occurredAt);

        time.textContent = formatRecordTime(record.occurredAt);

        if (parsedDate) {
            time.dateTime = parsedDate.toISOString();
        }

        timeContainer.append(timeIcon, time);

        // Información del registro
        const body = document.createElement('div');
        body.className = 'audit-body';

        const title = document.createElement('h3');
        title.className = 'audit-title';
        title.textContent = 'Producción registrada';

        const product = document.createElement('p');
        product.className = 'audit-meta';
        product.textContent = record.palletTypeName;

        const quantity = document.createElement('p');
        quantity.className = 'audit-qty';
        quantity.textContent =
            `${Number(record.quantity).toLocaleString('es-MX')} tarimas`;

        body.append(title, product, quantity);

        // Folio
        const folio = document.createElement('span');
        folio.className = 'lot-chip';
        folio.textContent = `PR-${record.id}`;

        item.append(timeContainer, body, folio);

        return item;
    }



    // ==========================================
    // CATÁLOGO DE ESTACAS PARA VENTA
    // ==========================================

    async function loadSalesCatalog() {
        if (!salesTableBody) return;

        salesTableBody.replaceChildren();

        const loadingRow = document.createElement('tr');
        const loadingCell = document.createElement('td');

        loadingCell.colSpan = 4;
        loadingCell.textContent = 'Cargando disponibilidad...';

        loadingRow.appendChild(loadingCell);
        salesTableBody.appendChild(loadingRow);

        try {
            const response = await fetch('/api/inventory/loads', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if (response.status === 401 || response.status === 403) {
                window.location.replace('/');
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || 'No se pudo consultar la disponibilidad.'
                );
            }

            salesTotal.textContent =
                Number(data.totalAvailableLoads).toLocaleString('es-MX');

            const availableTypes = data.availability.filter(
                item => item.availableLoads > 0
            );

            salesProductCount.textContent =
                `${availableTypes.length} tipos disponibles`;

            salesTableBody.replaceChildren();

            if (data.availability.length === 0) {
                const row = document.createElement('tr');
                const cell = document.createElement('td');

                cell.colSpan = 4;
                cell.textContent = 'No hay tipos de tarima registrados.';

                row.appendChild(cell);
                salesTableBody.appendChild(row);

                return;
            }

            data.availability.forEach(item => {
                salesTableBody.appendChild(
                    createSalesCatalogRow(item)
                );
            });

        } catch (error) {
            console.error('Error loading sales catalog:', error);

            salesTableBody.replaceChildren();

            const row = document.createElement('tr');
            const cell = document.createElement('td');

            cell.colSpan = 4;
            cell.textContent =
                'No fue posible cargar el catálogo de estacas.';

            row.appendChild(cell);
            salesTableBody.appendChild(row);
        }
    }

    function createSalesCatalogRow(item) {
        const row = document.createElement('tr');

        // Tipo de tarima
        const nameCell = document.createElement('td');

        const productName = document.createElement('div');
        productName.className = 'product-name';
        productName.textContent = item.name;

        const productCode = document.createElement('div');
        productCode.className = 'product-lot';
        productCode.textContent = item.code;

        nameCell.append(productName, productCode);

        // Estacas disponibles
        const availabilityCell = document.createElement('td');
        availabilityCell.className = 'product-qty';
        availabilityCell.textContent =
            Number(item.availableLoads).toLocaleString('es-MX');

        // Cantidad a vender
        const quantityCell = document.createElement('td');

        const quantityInput = document.createElement('input');
        quantityInput.type = 'number';
        quantityInput.className = 'sales-quantity-input';
        quantityInput.min = '1';
        quantityInput.max = String(item.availableLoads);
        quantityInput.value = item.availableLoads > 0 ? '1' : '0';
        quantityInput.disabled = item.availableLoads === 0;
        quantityInput.setAttribute(
            'aria-label',
            `Cantidad de estacas de ${item.name} a vender`
        );

        quantityCell.appendChild(quantityInput);

        // Botón de venta
        const actionCell = document.createElement('td');

        const sellButton = document.createElement('button');
        sellButton.type = 'button';
        sellButton.className = 'sell-loads-button';
        sellButton.textContent = 'Vender';
        sellButton.disabled = item.availableLoads === 0;

        sellButton.dataset.palletTypeId = item.palletTypeId;
        sellButton.dataset.palletTypeName = item.name;

        actionCell.appendChild(sellButton);

        row.append(
            nameCell,
            availabilityCell,
            quantityCell,
            actionCell
        );

        return row;
    }

    // Delegación de eventos para los botones de venta.
    salesTableBody.addEventListener('click', async event => {
        const sellButton = event.target.closest('.sell-loads-button');

        if (!sellButton || sellButton.disabled) return;

        const row = sellButton.closest('tr');
        const quantityInput = row.querySelector('.sales-quantity-input');

        const palletTypeId = sellButton.dataset.palletTypeId;
        const palletTypeName = sellButton.dataset.palletTypeName;
        const requestedQuantity = Number(quantityInput.value);

        const availableQuantity = Number(quantityInput.max);

        if (
            !Number.isSafeInteger(requestedQuantity) ||
            requestedQuantity < 1 ||
            requestedQuantity > availableQuantity
        ) {
            salesMessage.textContent =
                `Ingresa una cantidad entre 1 y ${availableQuantity}.`;
            return;
        }

        const confirmation = window.confirm(
            `¿Confirmas la venta de ${requestedQuantity} estaca(s) de ${palletTypeName}?\n\n` +
            `Se descontarán ${requestedQuantity * 22} pallets del inventario.`
        );

        if (!confirmation) return;

        sellButton.disabled = true;
        quantityInput.disabled = true;
        sellButton.textContent = 'Procesando...';
        salesMessage.textContent = 'Registrando venta...';

        try {
            const response = await fetch(
                '/api/inventory/loads/dispatch',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        palletTypeId,
                        quantity: requestedQuantity
                    })
                }
            );

            const data = await response.json();

            if (response.status === 401 || response.status === 403) {
                window.location.replace('/');
                return;
            }

            if (!response.ok) {
                throw new Error(
                    data.error || 'No se pudo registrar la venta.'
                );
            }

            salesMessage.textContent =
                `Venta registrada: ${data.dispatchedCount} estaca(s) de ${palletTypeName}.`;

            await loadSalesCatalog();

        } catch (error) {
            console.error('Error selling loads:', error);

            salesMessage.textContent = error.message;

            sellButton.disabled = false;
            quantityInput.disabled = false;
            sellButton.textContent = 'Vender';
        }
    });

    // ==========================================
    // 05. VALIDAR SESIÓN Y ROL
    // ==========================================

    async function validateSession() {
        try {
            const response = await fetch('/api/auth/me', {
                credentials: 'same-origin'
            });

            if (response.status === 401) {
                window.location.replace('/');
                return false;
            }

            if (!response.ok) {
                throw new Error('No fue posible validar la sesión.');
            }

            const data = await response.json();

            if (data.user.role !== 'worker') {
                if (data.user.role === 'admin') {
                    window.location.replace('/admin.html');
                } else {
                    window.location.replace('/');
                }

                return false;
            }

            return true;

        } catch (error) {
            console.error('Session validation error:', error);
            showMessage('Error al validar la sesión.', true);
            return false;
        }
    }

    // ==========================================
    // 06. REGISTRAR PRODUCCIÓN
    // ==========================================

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (isSubmitting) return;

        const palletTypeId = productSelect.value;

        if (!palletTypeId) {
            showMessage('Selecciona un producto.', true);
            return;
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            showMessage('La cantidad debe ser mayor a cero.', true);
            return;
        }

        isSubmitting = true;
        submitButton.disabled = true;

        showMessage('Registrando producción...');

        try {
            const response = await fetch('/api/production', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    clientEventId: crypto.randomUUID(),
                    palletTypeId,
                    quantity
                })
            });

            const data = await response.json();

            if (!response.ok) {
                if (response.status === 401) {
                    window.location.replace('/');
                    return;
                }

                if (response.status === 403) {
                    showMessage('No tienes permiso para realizar esta acción.', true);
                    return;
                }

                if (response.status === 409) {
                    showMessage('Este registro ya fue recibido.', true);
                    return;
                }

                throw new Error(
                    data.error || 'No se pudo registrar la producción.'
                );
            }

            // Reiniciar formulario después del registro exitoso.
            quantity = 1;
            productSelect.value = '';

            updateQuantity();
            updateProductSummary();

            showMessage('¡Producción registrada correctamente!');
            window.dispatchEvent(new Event('production:registered'));

        } catch (error) {
            console.error('Production registration error:', error);
            showMessage(error.message, true);

        } finally {
            isSubmitting = false;
            submitButton.disabled = false;
        }
    });

    // ==========================================
    // 07. INICIALIZACIÓN
    // ==========================================

    async function initializeWorkerPanel() {
        const isAuthenticated = await validateSession();

        if (!isAuthenticated) return;

        await loadPalletTypes();
        await loadMyProductionRecords();
        await loadSalesCatalog();

        updateQuantity();
        updateProductSummary();
    }
    if (logoutButton) {
        logoutButton.addEventListener('click', async () => {
            logoutButton.disabled = true;
            logoutButton.textContent = 'Closing session...';

            try {
                const response = await fetch('/api/auth/logout', {
                    method: 'POST',
                    credentials: 'same-origin'
                });

                if (!response.ok) {
                    throw new Error('Server could not close session');
                }

                window.location.replace('/');

            } catch (error) {
                console.error('Error while logout:', error);

                showMessage('Cannot logout, try again later');

                logoutButton.disabled = false;
                logoutButton.textContent = 'Logout';
            }
        });
    }

    window.addEventListener('production:registered', () => {
        loadMyProductionRecords();
        loadSalesCatalog();
    });

    initializeWorkerPanel();

});
