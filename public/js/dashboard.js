document.addEventListener('DOMContentLoaded', () =>{
    const requiredRole = document.body.dataset.requiredRole;
    const fullNameElement = document.getElementById('user-full-name');
    const usernameElement = document.getElementById('user-username');
    const roleElement = document.getElementById('user-role');
    const messageElement = document.getElementById('dashboard-message');
    const logoutButton =document.getElementById('logout-button');

    function showMessage(text){
        messageElement.textContent = text;
        messageElement.hidden = false;
    }

    function redirectByRole(role){
        if (role=== 'admin'){
            window.location.replace('/admin.html');
        }
        else if(role==='worker'){
            window.location.replace('/worker.html');
        }
        else{
            window.location.replace('/')
        }
    }

    async function loadSession() {
        try {
            const response = await fetch('/api/auth/me', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if(response.status===401){
                window.location.replace('/');
                return;
            }

            if(!response.ok){
                throw new Error('Cannot get session');
            }

            const data = await response.json();
            const user=data.user;

            if(!user || !['admin', 'worker'].includes(user.role)){
                window.location.replace('/');
                return;
            }

            if(user.role !== requiredRole){
                redirectByRole(user.role);
                return;
            }

            fullNameElement.textContent = user.fullName;
            usernameElement.textContent = user.username;
            roleElement.textContent = user.role === 'admin' ? 'Administrator' : 'Worker';

        } catch (error) {
            console.error('Error loading session: ', error);
            showMessage('Cannot verify session');
        }
    }

    logoutButton.addEventListener('click', async () =>{
        logoutButton.disabled = true;
        logoutButton.textContent = 'Closing session...';

        try {
            const response = await fetch('api/auth/logout', {
                method: 'POST',
                credentials: "same-origin"
            });

            if (!response.ok){
                throw new Error('Server couldnt closed session');
            }

            window.location.replace('/');
        } catch (error) {
            console.error('Error while logout', error);
            showMessage('Cannot logout, try again later');
            logoutButton.disabled=false;
            logoutButton.textContent='logout';
            
        }
    });
    loadSession();
});