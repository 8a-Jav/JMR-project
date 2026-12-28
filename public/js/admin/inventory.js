
document.addEventListener('DOMContentLoaded', () => {

    // ==========================================
    // ELEMENTOS DEL DOM
    // ==========================================
    const inventoryStockList = document.getElementById('inventory-stock-list');
    const inventoryStockMessage = document.getElementById('inventory-stock-message');
    const refreshInventoryButton = document.getElementById('refresh-inventory-button');

    const palletTypesList =
        document.getElementById('pallet-types-list');

    const catalogMessage =
        document.getElementById('pallet-types-message');

    const dialog =
        document.getElementById('pallet-form-dialog');

    const openFormButton =
        document.getElementById('open-pallet-form-button');

    const closeFormButton =
        document.getElementById('close-pallet-form-button');

    const cancelFormButton =
        document.getElementById('cancel-pallet-form-button');

    const createForm =
        document.getElementById('create-pallet-form');

    const codeInput =
        document.getElementById('pallet-code');

    const nameInput =
        document.getElementById('pallet-name');

    const formMessage =
        document.getElementById('pallet-form-message');

    const saveButton =
        document.getElementById('save-pallet-button');

        // Catálogo de estacas disponibles
    const adminSalesCatalog =
        document.getElementById('admin-sales-catalog');

    const adminSalesMessage =
        document.getElementById('admin-sales-message');

    const adminSalesTotal =
        document.getElementById('admin-sales-total');

    const adminSalesProductCount =
        document.getElementById('admin-sales-product-count');

    const refreshLoadsButton =
        document.getElementById('refresh-loads-button');


    // Evitar errores si el HTML no contiene el catálogo
    if (
        !palletTypesList ||
        !dialog ||
        !createForm
    ) {
        return;
    }


    // ==========================================
    // MENSAJES
    // ==========================================

    function showCatalogMessage(message) {
        catalogMessage.textContent = message;
        catalogMessage.hidden = false;
    }

    function hideCatalogMessage() {
        catalogMessage.textContent = '';
        catalogMessage.hidden = true;
    }

    function showFormMessage(message) {
        formMessage.textContent = message;
        formMessage.hidden = false;
    }

    function hideFormMessage() {
        formMessage.textContent = '';
        formMessage.hidden = true;
    }


    // ==========================================
    // RENDERIZAR CATÁLOGO
    // ==========================================

    function createPalletCard(palletType) {

        const card = document.createElement('div');
        card.className = 'white-card';

        const header = document.createElement('div');
        header.className = 'flex-between';

        const information = document.createElement('div');

        const name = document.createElement('h4');
        name.style.fontSize = '0.95rem';
        name.textContent = palletType.name;

        const code = document.createElement('p');
        code.style.fontSize = '0.82rem';
        code.style.color = 'var(--text-muted)';
        code.textContent = `Código: ${palletType.code}`;

        information.append(name, code);

        const status = document.createElement('span');
        status.style.fontSize = '0.8rem';
        status.style.fontWeight = '700';

        const isActive =
            Number(palletType.isActive) === 1 ||
            palletType.isActive === true;

        status.textContent = isActive ? 'Activo' : 'Inactivo';

        status.style.color = isActive
            ? 'var(--status-green-text)'
            : 'var(--truffle-trouble)';

        header.append(information, status);
        card.appendChild(header);

        return card;
    }


    // ==========================================
    // CONSULTAR TIPOS DE TARIMA
    // ==========================================

    async function loadPalletTypes() {

        hideCatalogMessage();

        palletTypesList.replaceChildren();

        const loading = document.createElement('div');
        loading.className = 'white-card';
        loading.textContent = 'Cargando catálogo...';

        palletTypesList.appendChild(loading);

        try {

            const response = await fetch(
                '/api/admin/pallet-types',
                {
                    method: 'GET',
                    credentials: 'same-origin'
                }
            );

            if (response.status === 401 ||
                response.status === 403) {
                window.location.replace('/');
                return;
            }

            if (!response.ok) {
                throw new Error(
                    'No fue posible consultar los tipos de tarima.'
                );
            }

            const data = await response.json();

            const palletTypes = data.palletTypes || [];

            palletTypesList.replaceChildren();

            if (palletTypes.length === 0) {

                const emptyMessage =
                    document.createElement('div');

                emptyMessage.className = 'white-card';
                emptyMessage.textContent =
                    'Todavía no existen tipos de tarima registrados.';

                palletTypesList.appendChild(emptyMessage);
                return;
            }

            palletTypes.forEach(palletType => {
                palletTypesList.appendChild(
                    createPalletCard(palletType)
                );
            });

        } catch (error) {

            console.error(
                'Error loading pallet types:',
                error
            );

            palletTypesList.replaceChildren();

            showCatalogMessage(
                'No fue posible cargar el catálogo de tarimas.'
            );
        }
    }


    // ==========================================
    // FORMULARIO
    // ==========================================

    function openPalletForm() {
        hideFormMessage();
        dialog.showModal();
        codeInput.focus();
    }

    function closePalletForm() {
        dialog.close();
        createForm.reset();
        hideFormMessage();
    }

    function createInventoryStockCard(item) {
        const card = document.createElement('div');
        card.className = 'white-card';

        const header = document.createElement('div');
        header.className = 'flex-between';

        const information = document.createElement('div');

        const name = document.createElement('h3');
        name.textContent = item.name;

        const code = document.createElement('p');
        code.textContent = `Código: ${item.code}`;

        const stockContainer = document.createElement('div');

        const stockLabel = document.createElement('p');
        stockLabel.textContent = 'Existencias disponibles';

        const stockValue = document.createElement('h2');
        stockValue.textContent = `${item.stock.toLocaleString('es-MX')} tarimas`;

        information.appendChild(name);
        information.appendChild(code);

        stockContainer.appendChild(stockLabel);
        stockContainer.appendChild(stockValue);

        header.appendChild(information);
        header.appendChild(stockContainer);

        card.appendChild(header);

        if (!item.isActive) {
            const status = document.createElement('p');
            status.textContent = 'Tipo inactivo';
            card.appendChild(status);
        }

        return card;
    }
    async function loadInventoryStock() {
        if (!inventoryStockList) return;

        inventoryStockList.replaceChildren();

        const loadingMessage = document.createElement('div');
        loadingMessage.className = 'white-card';
        loadingMessage.textContent = 'Cargando existencias...';

        inventoryStockList.appendChild(loadingMessage);

        try {
            const response = await fetch('/api/inventory/stock', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if (response.status === 401 || response.status === 403) {
                window.location.href = '/';
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'No se pudieron consultar las existencias.');
            }

            inventoryStockList.replaceChildren();

            if (!data.inventory || data.inventory.length === 0) {
                const emptyMessage = document.createElement('div');
                emptyMessage.className = 'white-card';
                emptyMessage.textContent = 'No hay tipos de tarima registrados.';

                inventoryStockList.appendChild(emptyMessage);
                return;
            }

            data.inventory.forEach(item => {
                inventoryStockList.appendChild(
                    createInventoryStockCard(item)
                );
            });

        } catch (error) {
            console.error('Error loading inventory stock:', error);

            inventoryStockList.replaceChildren();

            const errorMessage = document.createElement('div');
            errorMessage.className = 'white-card';
            errorMessage.textContent = 'No fue posible cargar las existencias.';

            inventoryStockList.appendChild(errorMessage);
        }
    }

    // ==========================================
    // CATÁLOGO DE ESTACAS DISPONIBLES
    // ==========================================

    function showAdminSalesMessage(message, isError = false) {
        if (!adminSalesMessage) return;

        adminSalesMessage.textContent = message;
        adminSalesMessage.hidden = false;

        adminSalesMessage.style.color = isError
            ? 'var(--truffle-trouble)'
            : 'var(--status-green-text)';
    }

    function hideAdminSalesMessage() {
        if (!adminSalesMessage) return;

        adminSalesMessage.textContent = '';
        adminSalesMessage.hidden = true;
    }

    function createAdminSalesRow(item) {
        const row = document.createElement('div');
        row.className = 'white-card';

        const header = document.createElement('div');
        header.className = 'flex-between';

        const information = document.createElement('div');

        const name = document.createElement('h4');
        name.textContent = item.name;

        const code = document.createElement('p');
        code.style.fontSize = '0.82rem';
        code.style.color = 'var(--text-muted)';
        code.textContent = `Código: ${item.code}`;

        information.append(name, code);

        const available = document.createElement('div');

        const availableLabel = document.createElement('p');
        availableLabel.textContent = 'Estacas disponibles';

        const availableValue = document.createElement('h3');
        availableValue.textContent =
            Number(item.availableLoads).toLocaleString('es-MX');

        available.append(availableLabel, availableValue);

        header.append(information, available);

        const controls = document.createElement('div');
        controls.className = 'flex-between';

        const quantityLabel = document.createElement('label');
        quantityLabel.textContent = 'Cantidad a vender:';

        const quantityInput = document.createElement('input');
        quantityInput.type = 'number';
        quantityInput.className = 'admin-sales-quantity-input';
        quantityInput.min = '1';
        quantityInput.max = String(item.availableLoads);
        quantityInput.value = item.availableLoads > 0 ? '1' : '0';
        quantityInput.disabled = item.availableLoads <= 0;

        const sellButton = document.createElement('button');
        sellButton.type = 'button';
        sellButton.className = 'admin-sell-loads-button';
        sellButton.textContent = 'Vender';
        sellButton.disabled = item.availableLoads <= 0;

        sellButton.dataset.palletTypeId = item.palletTypeId;
        sellButton.dataset.palletTypeName = item.name;
        sellButton.dataset.availableLoads = item.availableLoads;

        controls.append(
            quantityLabel,
            quantityInput,
            sellButton
        );

        row.append(header, controls);

        return row;
    }

    async function loadAdminSalesCatalog() {
        if (!adminSalesCatalog) return;

        hideAdminSalesMessage();

        adminSalesCatalog.replaceChildren();

        const loading = document.createElement('div');
        loading.className = 'white-card';
        loading.textContent = 'Cargando estacas disponibles...';

        adminSalesCatalog.appendChild(loading);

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
                    data.error || 'No fue posible consultar las estacas.'
                );
            }

            const availability = data.availability || [];

            const totalLoads = availability.reduce(
                (total, item) => total + Number(item.availableLoads || 0),
                0
            );

            const availableProducts = availability.filter(
                item => Number(item.availableLoads) > 0
            ).length;

            adminSalesTotal.textContent =
                totalLoads.toLocaleString('es-MX');

            adminSalesProductCount.textContent =
                availableProducts.toLocaleString('es-MX');

            adminSalesCatalog.replaceChildren();

            if (availability.length === 0) {
                const emptyMessage = document.createElement('div');
                emptyMessage.className = 'white-card';
                emptyMessage.textContent =
                    'No hay tipos de tarima registrados.';

                adminSalesCatalog.appendChild(emptyMessage);
                return;
            }

            availability.forEach(item => {
                adminSalesCatalog.appendChild(
                    createAdminSalesRow(item)
                );
            });

        } catch (error) {
            console.error('Error loading sales catalog:', error);

            adminSalesCatalog.replaceChildren();

            const errorMessage = document.createElement('div');
            errorMessage.className = 'white-card';
            errorMessage.textContent =
                'No fue posible cargar las estacas disponibles.';

            adminSalesCatalog.appendChild(errorMessage);

            showAdminSalesMessage(error.message, true);
        }
    }

    async function dispatchAdminLoads(button) {
        const row = button.closest('.white-card');

        if (!row) return;

        const quantityInput =
            row.querySelector('.admin-sales-quantity-input');

        const quantity = Number(quantityInput.value);
        const maxQuantity = Number(button.dataset.availableLoads);

        const palletTypeId = Number(button.dataset.palletTypeId);
        const palletTypeName = button.dataset.palletTypeName;

        if (
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            quantity > maxQuantity
        ) {
            showAdminSalesMessage(
                `Ingresa una cantidad entre 1 y ${maxQuantity}.`,
                true
            );
            return;
        }

        const totalPallets = quantity * 22;

        const confirmed = window.confirm(
            `¿Confirmas la venta de ${quantity} estaca(s) de ${palletTypeName}?\n\n` +
            `Total de tarimas: ${totalPallets}.\n\n` +
            'Esta operación no se puede deshacer desde este apartado.'
        );

        if (!confirmed) return;

        button.disabled = true;
        button.textContent = 'Procesando...';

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
                        quantity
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
                    data.error || 'No fue posible completar la venta.'
                );
            }

            showAdminSalesMessage(
                `Venta completada: ${data.dispatchedCount} estaca(s) de ${palletTypeName}. ` +
                `Total: ${data.dispatchedPallets} tarimas.`
            );

            // Actualizar existencias y catálogo de estacas.
            await Promise.all([
                loadInventoryStock(),
                loadAdminSalesCatalog()
            ]);

        } catch (error) {
            console.error('Error dispatching loads:', error);

            showAdminSalesMessage(error.message, true);

            // Volver a consultar el catálogo para reflejar el estado real.
            await loadAdminSalesCatalog();

        } finally {
            // El botón pudo haber sido reemplazado al actualizar el catálogo.
            button.disabled = false;
            button.textContent = 'Vender';
        }
    }

    // ==========================================
    // CREAR TIPO DE TARIMA
    // ==========================================

    async function createPalletType(event) {

        event.preventDefault();

        hideFormMessage();

        const code = codeInput.value.trim().toUpperCase();
        const name = nameInput.value.trim();

        if (!code || !name) {
            showFormMessage(
                'Debes completar todos los campos.'
            );
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = 'Creando...';

        try {
            const response = await fetch(
                '/api/admin/pallet-types',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        code,
                        name
                    })
                }
            );

            const data = await response.json();

            if (response.status === 401 ||
                response.status === 403) {
                window.location.replace('/');
                return;
            }

            if (!response.ok) {
                throw new Error(
                    data.error || 'No fue posible crear la tarima.'
                );
            }

            closePalletForm();

            // Actualizar catálogo sin recargar la página
            await loadPalletTypes();
            await loadInventoryStock();

            showCatalogMessage(
                `El tipo de tarima ${data.palletType.code} fue creado correctamente.`
            );

        } catch (error) {

            console.error(
                'Error creating pallet type:',
                error
            );

            showFormMessage(error.message);

        } finally {

            saveButton.disabled = false;
            saveButton.textContent = 'Crear tarima';
        }
    }


    // ==========================================
    // EVENT LISTENERS
    // ==========================================

    if (refreshInventoryButton) {
        refreshInventoryButton.addEventListener('click', loadInventoryStock);
    }

    openFormButton.addEventListener(
        'click',
        openPalletForm
    );

    closeFormButton.addEventListener(
        'click',
        closePalletForm
    );

    cancelFormButton.addEventListener(
        'click',
        closePalletForm
    );

    createForm.addEventListener(
        'submit',
        createPalletType
    );

        if (refreshLoadsButton) {
        refreshLoadsButton.addEventListener(
            'click',
            loadAdminSalesCatalog
        );
    }

    if (adminSalesCatalog) {
        adminSalesCatalog.addEventListener('click', event => {
            const button = event.target.closest(
                '.admin-sell-loads-button'
            );

            if (!button || button.disabled) return;

            dispatchAdminLoads(button);
        });
    }

    // ==========================================
    // INICIALIZACIÓN
    // ==========================================

    loadPalletTypes();
    loadInventoryStock();
    loadAdminSalesCatalog();

});
