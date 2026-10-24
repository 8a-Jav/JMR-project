document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('login-form');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const loginButton = document.getElementById('login-button');
    const message = document.getElementById('login-message');

    function showMessage(text, isError = true){
        message.textContent = text;
        message.hidden = false;
        message.style.color = isError? '#b42318' : '#18794e'
    }

    function clearMessage(){
        message.textContent = '';
        message.hidden = true;
    }

    async function checkExistingSession() {
        try {
            const response = await fetch('/api/auth/me',{
                method: 'GET',
                credentials: 'same-origin'
            });
            if (!response.ok){
                return;
            }

            const data =await response.json();

            if (data.user){
                redirectByRole(data.user.role);
            }
        } catch (error) {
            console.error('Session Couldnt be verified:', error);
        }
    }

    function redirectByRole(role){
        if (role=== 'admin'){
            window.location.href = '/admin.html';
        }
        else if(role==='worker'){
            window.location.href = '/worker.html';
        }
        else{
            showMessage(`Your rol's account is not valid`);
        }
    }

    form.addEventListener('submit', async(event)=>{
        event.preventDefault();
        clearMessage();

        const username = usernameInput.value.trim();
        const password = passwordInput.value;

        if (!username || !password){
            showMessage('Introduce username and password');
            return;
        }

        loginButton.disabled = true;
        loginButton.textContent = 'Login...'

        try {
            const response = await fetch('/api/auth/login',{
                method: 'POST',
                headers:{
                    'Content-Type' : 'application/json'
                },
                credentials: 'same-origin',
                body: JSON.stringify({username, password})
            });

            const data = await response.json();
            console.log(data)

            if(!response.ok){
                showMessage(data.error || 'Cannot login'); 
                return;
            }

            if (!data.user || !data.user.role){
                showMessage('Server cannot return expected information');
                return;
            }

            showMessage('Succesful Login', false);
            redirectByRole(data.user.role);
        } catch (error) {
            console.error('Error in login', error);
            showMessage('Unable to connect to the server, Check to see if it is running');
        } finally{
            loginButton.disabled = false;
            loginButton.textContent = 'Login';
        }
    });

    checkExistingSession();
})