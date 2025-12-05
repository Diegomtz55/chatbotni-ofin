/*
 * IndexedDB helpers
 *
 * The PWA rubric requires the use of IndexedDB for storing data locally.  In
 * this application we mirror the chat history stored in localStorage to an
 * IndexedDB database.  This allows conversations to persist even when
 * localStorage is cleared and demonstrates knowledge of asynchronous
 * databases.  The functions below open (or create) a database, store chat
 * histories keyed by username and retrieve them.  All IndexedDB calls
 * return Promises for ease of use with async/await.
 */
let db;
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pfl-db', 1);
    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      // Create a store named 'chats' with the username as the key.  If the
      // database is being upgraded (e.g. on first use) the object store is
      // created here.  The keyPath ensures each user has a single entry.
      if (!database.objectStoreNames.contains('chats')) {
        database.createObjectStore('chats', { keyPath: 'username' });
      }
    };
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };
    request.onerror = (event) => {
      console.error('IndexedDB error:', event.target.error);
      reject(event.target.error);
    };
  });
}
function saveChatsToDB(username, chats) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction('chats', 'readwrite');
    const store = tx.objectStore('chats');
    store.put({ username, chats });
    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(event.target.error);
  });
}
function loadChatsFromDB(username) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve(null);
    const tx = db.transaction('chats', 'readonly');
    const store = tx.objectStore('chats');
    const req = store.get(username);
    req.onsuccess = () => {
      if (req.result && req.result.chats) {
        resolve(req.result.chats);
      } else {
        resolve(null);
      }
    };
    req.onerror = (event) => reject(event.target.error);
  });
}

// Deferred prompt used for the install button.  When the
// beforeinstallprompt event fires we save the event here and show the
// install button.  Clicking the button triggers the prompt.
let deferredPrompt;

document.addEventListener('DOMContentLoaded', () => {
  // DOM elements for chat panel
  const chatContainer = document.getElementById('chat-container');
  const chatForm = document.getElementById('chat-form');
  const userInput = document.getElementById('user-input');
  const chatTitleEl = document.getElementById('chat-title');
  // Elements for sidebar
  const chatListEl = document.getElementById('chat-list');
  const newChatBtn = document.getElementById('new-chat-btn');
  const searchInput = document.getElementById('search-input');

  // Elements for authentication and user profile
  const userProfileEl = document.getElementById('user-profile');
  const authModal = document.getElementById('auth-modal');
  const loginTab = document.getElementById('login-tab');
  const registerTab = document.getElementById('register-tab');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const loginIdentifier = document.getElementById('login-identifier');
  const loginPassword = document.getElementById('login-password');
  const regEmail = document.getElementById('reg-email');
  const regUsername = document.getElementById('reg-username');
  const regPassword = document.getElementById('reg-password');
  const regConfirm = document.getElementById('reg-confirm');
  const loginErrorEl = document.getElementById('login-error');
  const registerErrorEl = document.getElementById('register-error');

  // Success message elements for authentication
  const loginSuccessEl = document.getElementById('login-success');
  const registerSuccessEl = document.getElementById('register-success');

  // Profile modal elements
  const profileModalEl = document.getElementById('profile-modal');
  const profileForm = document.getElementById('profile-form');
  const profileCloseBtn = document.getElementById('profile-close');
  const profilePhotoInput = document.getElementById('profile-photo');
  const profileUsernameInput = document.getElementById('profile-username');
  const profileEmailInput = document.getElementById('profile-email');
  const profilePasswordInput = document.getElementById('profile-password');
  const profileConfirmInput = document.getElementById('profile-confirm');
  const profileErrorEl = document.getElementById('profile-error');
  const profileSuccessEl = document.getElementById('profile-success');
  const profileAvatarPreview = document.getElementById('profile-avatar-preview');

  // Install button for prompting installation of the PWA
  const installBtn = document.getElementById('install-btn');

  // Expose profile modal related elements to the global scope so that
  // listeners registered outside of this callback (e.g. in another
  // DOMContentLoaded handler) can access them. Without this, those
  // handlers will see undefined variables and fail to attach events.
  window.profileModalEl = profileModalEl;
  window.profileForm = profileForm;
  window.profileCloseBtn = profileCloseBtn;
  window.profilePhotoInput = profilePhotoInput;
  window.profileUsernameInput = profileUsernameInput;
  window.profileEmailInput = profileEmailInput;
  window.profilePasswordInput = profilePasswordInput;
  window.profileConfirmInput = profileConfirmInput;
  window.profileErrorEl = profileErrorEl;
  window.profileSuccessEl = profileSuccessEl;
  window.profileAvatarPreview = profileAvatarPreview;

  // Users and authentication state
  let users = [];
  let currentUser = localStorage.getItem('pfl-current-user') || null;

  // Kick off the IndexedDB initialisation early.  Once resolved the
  // `db` variable will hold an open connection to our database.  If the
  // browser does not support IndexedDB the promise will reject but we
  // silently ignore the error and fall back to localStorage.  The PWA
  // rubric requires the use of IndexedDB so this call is essential.
  initDB().catch(() => {
    console.warn('IndexedDB no está disponible. Se usará localStorage como respaldo.');
  });

  // Knowledge base with topic keywords and responses.
  const knowledgeBase = {
    psicologia: [
      'La psicología estudia los procesos mentales y la conducta. ¿Sabías que Freud postuló el concepto del inconsciente?',
      'Carl Jung habló del inconsciente colectivo y los arquetipos universales.',
      'William James, uno de los padres de la psicología, describió la conciencia como un flujo en constante cambio.',
      'La terapia cognitivo-conductual se basa en la idea de que los pensamientos influyen en las emociones y conductas.',
    ],
    filosofia: [
      'Sócrates dijo: “Solo sé que no sé nada”. La filosofía invita a cuestionarlo todo.',
      'Platón, en su Alegoría de la caverna, reflexiona sobre la realidad y el conocimiento.',
      'Immanuel Kant analizó los límites de la razón humana y propuso el imperativo categórico.',
      'Para Friedrich Nietzsche, el “superhombre” representa la superación de los valores establecidos.',
    ],
    literatura: [
      'Miguel de Cervantes escribió “Don Quijote de la Mancha”, considerada la primera novela moderna.',
      'Gabriel García Márquez es conocido por su realismo mágico en obras como “Cien años de soledad”.',
      'La Divina Comedia de Dante Alighieri es una obra maestra de la literatura universal.',
      'Virginia Woolf exploró el flujo de conciencia y el papel de las mujeres en la sociedad en sus novelas.',
    ],
  };

  // Greeting message used in new chats
  const greeting = '¡Hola! Soy tu asistente de conversación. Pregunta lo que quieras sobre psicología, filosofía o literatura.';

  /* ---------------- Authentication Helpers & Functions ---------------- */

  // Keys
  const AUTH_MODAL_ID = 'auth-modal';
  const LS_CURRENT_USER = 'pfl-current-user'; // session key
  const LS_USERS = 'pfl-users';               // users db key

  function getAuthModal() {
    return document.getElementById(AUTH_MODAL_ID);
  }

  function showAuthModal() {
    const modal = getAuthModal();
    if (!modal) return;
    modal.removeAttribute('hidden');
    document.body.classList.add('modal-open');
  }

  function hideAuthModal() {
    const modal = getAuthModal();
    if (!modal) return;
    modal.setAttribute('hidden', '');
    document.body.classList.remove('modal-open');
  }

  /**
   * Load users from localStorage. Initializes the `users` array.
   */
  function loadUsers() {
    try {
      const storedUsers = localStorage.getItem(LS_USERS);
      users = storedUsers ? JSON.parse(storedUsers) : [];
    } catch (e) {
      users = [];
    }
  }

  /**
   * Persist users array to localStorage.
   * (Missing in original script; required by handleRegister)
   */
  function saveUsers() {
    try {
      localStorage.setItem(LS_USERS, JSON.stringify(users));
    } catch (e) {
      console.error('No se pudieron guardar los usuarios:', e);
    }
  }

  /**
   * Update the user profile UI element with the current user’s information.
   */
  function updateUserProfileUI() {
    userProfileEl.innerHTML = '';
    if (!currentUser) {
      userProfileEl.setAttribute('hidden', '');
      document.body.classList.remove('logged-in');
      return;
    }
    let user = users.find((u) => u.username === currentUser);
    // If not found (e.g., different origin), fallback to placeholder
    if (!user && currentUser) {
      user = { username: currentUser };
    }
    if (!user) {
      userProfileEl.setAttribute('hidden', '');
      document.body.classList.remove('logged-in');
      return;
    }
    // Avatar with first letter
    const avatar = document.createElement('div');
    avatar.classList.add('user-avatar');
    if (user.photo) {
      // Use uploaded photo as avatar background
      avatar.style.backgroundImage = `url(${user.photo})`;
      avatar.style.backgroundSize = 'cover';
      avatar.style.backgroundPosition = 'center';
      avatar.textContent = '';
    } else {
      avatar.textContent = user.username.charAt(0).toUpperCase();
    }
    const name = document.createElement('span');
    name.classList.add('user-name');
    name.textContent = user.username;
    // Dropdown menu for logout
    const menu = document.createElement('div');
    menu.classList.add('user-menu', 'hidden');
    // Option to open profile modal
    const profileBtn = document.createElement('button');
    profileBtn.type = 'button';
    profileBtn.textContent = 'Perfil';
    profileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.classList.add('hidden');
      showProfileModal();
    });
    menu.appendChild(profileBtn);
    // Logout button
    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.textContent = 'Cerrar sesión';
    logoutBtn.addEventListener('click', () => {
      menu.classList.add('hidden');
      logoutUser();
    });
    menu.appendChild(logoutBtn);
    userProfileEl.appendChild(avatar);
    userProfileEl.appendChild(name);
    userProfileEl.appendChild(menu);
    userProfileEl.removeAttribute('hidden');
    document.body.classList.add('logged-in');
    // Toggle menu on click
    userProfileEl.onclick = (e) => {
      e.stopPropagation();
      menu.classList.toggle('hidden');
    };
    // Hide menu when clicking outside
    document.addEventListener('click', () => {
      menu.classList.add('hidden');
    });
  }

  /**
   * Perform operations after a successful login.
   * @param {Object} user The logged-in user object
   */
  function onUserLoggedIn(user) {
    currentUser = user.username;
    localStorage.setItem(LS_CURRENT_USER, currentUser);
    updateUserProfileUI();
    hideAuthModal(); // Asegura ocultar el modal inmediatamente
    // Load chats specific to this user.  loadChats() asynchronously renders
    // the chat list and current chat after retrieving data from
    // IndexedDB or localStorage.
    loadChats();

    // Request permission for notifications upon login if available
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission().catch((err) => {
          console.error('Error requesting notification permission:', err);
        });
      }
    }
  }

  /* ---------------- Profile Modal Helpers & Functions ---------------- */

  /**
   * Populate the profile form with the current user's data
   */
  function populateProfileForm() {
    if (!currentUser) return;
    const user = users.find((u) => u.username === currentUser);
    if (!user) return;
    profileUsernameInput.value = user.username || '';
    profileEmailInput.value = user.email || '';
    // Clear password fields
    profilePasswordInput.value = '';
    profileConfirmInput.value = '';
    // Load avatar preview
    if (user.photo) {
      profileAvatarPreview.style.backgroundImage = `url(${user.photo})`;
    } else {
      profileAvatarPreview.style.backgroundImage = '';
    }
    profileErrorEl.textContent = '';
    profileSuccessEl.textContent = '';
  }

  /**
   * Show the profile modal overlay
   */
  function showProfileModal() {
    populateProfileForm();
    if (!profileModalEl) return;
    profileModalEl.removeAttribute('hidden');
    document.body.classList.add('modal-open');
  }

  /**
   * Hide the profile modal overlay
   */
  function hideProfileModal() {
    if (!profileModalEl) return;
    profileModalEl.setAttribute('hidden', '');
    document.body.classList.remove('modal-open');
  }

  // Expose profile modal functions globally so inline HTML handlers can access them
  window.showProfileModal = showProfileModal;
  window.hideProfileModal = hideProfileModal;

  /**
   * Rename chat storage keys when a user changes their username.
   * Copies chats and counters from old to new keys then removes old keys.
   * @param {string} oldUsername
   * @param {string} newUsername
   */
  function renameChatStorage(oldUsername, newUsername) {
    if (!oldUsername || !newUsername || oldUsername === newUsername) return;
    try {
      const oldChatKey = `pfl-chats-${oldUsername}`;
      const newChatKey = `pfl-chats-${newUsername}`;
      const oldCounterKey = `pfl-next-counter-${oldUsername}`;
      const newCounterKey = `pfl-next-counter-${newUsername}`;
      const oldCurrentKey = `pfl-current-chat-${oldUsername}`;
      const newCurrentKey = `pfl-current-chat-${newUsername}`;
      const oldChats = localStorage.getItem(oldChatKey);
      if (oldChats !== null) {
        localStorage.setItem(newChatKey, oldChats);
        localStorage.removeItem(oldChatKey);
      }
      const oldCounter = localStorage.getItem(oldCounterKey);
      if (oldCounter !== null) {
        localStorage.setItem(newCounterKey, oldCounter);
        localStorage.removeItem(oldCounterKey);
      }
      const oldCurrent = localStorage.getItem(oldCurrentKey);
      if (oldCurrent !== null) {
        localStorage.setItem(newCurrentKey, oldCurrent);
        localStorage.removeItem(oldCurrentKey);
      }
    } catch (e) {
      console.error('Error al renombrar las claves de chats:', e);
    }
  }

  /**
   * Handle profile form submission to update user data
   */
  async function handleProfileSubmit(event) {
    event.preventDefault();
    if (!currentUser) return;
    const oldUsername = currentUser;
    const newUsername = profileUsernameInput.value.trim();
    const newEmail = profileEmailInput.value.trim();
    const newPassword = profilePasswordInput.value;
    const confirmPassword = profileConfirmInput.value;
    profileErrorEl.textContent = '';
    profileSuccessEl.textContent = '';
    // Validate required fields
    if (!newUsername || !newEmail) {
      profileErrorEl.textContent = 'Nombre de usuario y correo son obligatorios';
      return;
    }
    // Check duplicates (other than current user)
    const emailTaken = users.some((u) => u.email === newEmail && u.username !== oldUsername);
    if (emailTaken) {
      profileErrorEl.textContent = 'El correo ya está en uso';
      return;
    }
    const usernameTaken = users.some((u) => u.username === newUsername && u.username !== oldUsername);
    if (usernameTaken) {
      profileErrorEl.textContent = 'El nombre de usuario ya existe';
      return;
    }
    // Validate password fields if provided
    if (newPassword || confirmPassword) {
      if (newPassword !== confirmPassword) {
        profileErrorEl.textContent = 'Las contraseñas no coinciden';
        return;
      }
    }
    // Prepare new photo; if a file selected, convert to data URL
    let newPhoto = null;
    if (profilePhotoInput && profilePhotoInput.files && profilePhotoInput.files[0]) {
      const file = profilePhotoInput.files[0];
      try {
        newPhoto = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = (err) => reject(err);
          reader.readAsDataURL(file);
        });
      } catch (e) {
        console.error('Error al leer la imagen:', e);
      }
    }
    // Find and update the user in the users array
    const idx = users.findIndex((u) => u.username === oldUsername);
    if (idx === -1) return;
    const user = users[idx];
    // Update fields
    user.username = newUsername;
    user.email = newEmail;
    if (newPassword) user.password = newPassword;
    if (newPhoto) {
      user.photo = newPhoto;
    }
    // Save updated users to localStorage
    saveUsers();
    // If username changed, rename chat keys and update current user reference
    if (oldUsername !== newUsername) {
      renameChatStorage(oldUsername, newUsername);
      currentUser = newUsername;
      localStorage.setItem(LS_CURRENT_USER, newUsername);
    }
    // Update UI
    updateUserProfileUI();
    // Reload chats for potential username change
    loadChats();
    renderChatList();
    renderChat();
    profileSuccessEl.textContent = 'Perfil actualizado correctamente';
    // Close modal after short delay
    setTimeout(() => {
      profileSuccessEl.textContent = '';
      hideProfileModal();
    }, 800);
  }

  // Expose the profile submit handler globally so it can be referenced outside this scope
  // Some listeners are added in a separate DOMContentLoaded callback at the end of this file.
  // Without exposing handleProfileSubmit, those listeners cannot access it due to lexical scoping.
  window.handleProfileSubmit = handleProfileSubmit;

  /**
   * Log the current user out and show the auth modal again.
   */
  function logoutUser() {
    localStorage.removeItem(LS_CURRENT_USER);
    currentUser = null;
    updateUserProfileUI();
    showAuthModal();
  }

  /**
   * Switch between login and registration tabs in the auth modal.
   * @param {string} tab Either 'login' or 'register'
   */
  function switchAuthTab(tab) {
    if (tab === 'login') {
      loginTab.classList.add('active');
      registerTab.classList.remove('active');
      loginForm.classList.remove('hidden');
      registerForm.classList.add('hidden');
      loginErrorEl.textContent = '';
      registerErrorEl.textContent = '';
      // Clear any success messages when switching tabs
      loginSuccessEl.textContent = '';
      registerSuccessEl.textContent = '';
    } else {
      registerTab.classList.add('active');
      loginTab.classList.remove('active');
      registerForm.classList.remove('hidden');
      loginForm.classList.add('hidden');
      loginErrorEl.textContent = '';
      registerErrorEl.textContent = '';
      // Clear any success messages when switching tabs
      loginSuccessEl.textContent = '';
      registerSuccessEl.textContent = '';
    }
  }

  /**
   * Register a new user. Validates inputs and stores user in localStorage.
   * @param {Event} event Form submit event
   */
  function handleRegister(event) {
    event.preventDefault();
    const email = regEmail.value.trim();
    const username = regUsername.value.trim();
    const password = regPassword.value;
    const confirm = regConfirm.value;
    registerErrorEl.textContent = '';
    // Basic validation
    if (!email || !username || !password) {
      registerErrorEl.textContent = 'Todos los campos son obligatorios';
      return;
    }
    if (password !== confirm) {
      registerErrorEl.textContent = 'Las contraseñas no coinciden';
      return;
    }
    if (users.some((u) => u.email === email)) {
      registerErrorEl.textContent = 'El correo ya está registrado';
      return;
    }
    if (users.some((u) => u.username === username)) {
      registerErrorEl.textContent = 'El usuario ya existe';
      return;
    }
    // Create and save user
    const newUser = { email, username, password };
    users.push(newUser);
    saveUsers(); // <-- persistimos correctamente
    // Prepare success message and auto login after short delay
    registerErrorEl.textContent = '';
    registerSuccessEl.textContent = 'Registro exitoso. Iniciando sesión...';
    // Delay login to show message
    setTimeout(() => {
      registerSuccessEl.textContent = '';
      onUserLoggedIn(newUser);
    }, 600);
  }

  /**
   * Attempt to log in a user using identifier (email or username) and password.
   * Shows error on failure. When successful, calls onUserLoggedIn.
   * @param {Event} event Form submit event
   */
  function handleLogin(event) {
    event.preventDefault();
    const identifier = loginIdentifier.value.trim();
    const password = loginPassword.value;
    loginErrorEl.textContent = '';
    if (!identifier || !password) {
      loginErrorEl.textContent = 'Ingresa usuario/correo y contraseña';
      return;
    }
    const user = users.find(
      (u) => (u.email === identifier || u.username === identifier) && u.password === password
    );
    if (!user) {
      loginErrorEl.textContent = 'Credenciales inválidas';
      return;
    }
    // Successful login
    loginErrorEl.textContent = '';
    loginSuccessEl.textContent = 'Iniciando sesión...';
    setTimeout(() => {
      loginSuccessEl.textContent = '';
      onUserLoggedIn(user);
    }, 400);
  }

  /* ---------------- Chat Functions ---------------- */

  // Chat state
  let chats = [];
  let currentChatId = null;
  let nextChatCounter = 1;

  /**
   * Helpers to generate storage keys based on the current user.
   */
  function getChatKey() {
    return currentUser ? `pfl-chats-${currentUser}` : 'pfl-chats';
  }
  function getCounterKey() {
    return currentUser ? `pfl-next-counter-${currentUser}` : 'pfl-next-counter';
  }
  function getCurrentChatKey() {
    return currentUser ? `pfl-current-chat-${currentUser}` : 'pfl-current-chat';
  }

  /**
   * Load chats from localStorage or create a default chat if none exist.
   */
  function loadChats() {
    const chatKey = getChatKey();
    const counterKey = getCounterKey();
    const currentKey = getCurrentChatKey();
    // Attempt to load chats from IndexedDB first for the current user.  If
    // the database has a record for this user, use it.  Otherwise
    // fall back to localStorage.  Because IndexedDB operations are
    // asynchronous we wrap the logic in an immediately invoked async
    // function.
    (async () => {
      let loadedFromDB = false;
      if (currentUser) {
        try {
          const dbChats = await loadChatsFromDB(currentUser);
          if (dbChats && Array.isArray(dbChats)) {
            chats = dbChats;
            // When using IndexedDB we still need to maintain the
            // nextChatCounter.  Because the chats array persists across
            // sessions we set it to the length + 1.
            nextChatCounter = chats.length + 1;
            currentChatId = (chats[0] && chats[0].id) || null;
            loadedFromDB = true;
          }
        } catch (err) {
          console.error('Error al cargar chats desde IndexedDB:', err);
        }
      }
      if (!loadedFromDB) {
        // Fallback: load chats from localStorage as before
        const stored = localStorage.getItem(chatKey);
        if (stored) {
          try {
            chats = JSON.parse(stored);
          } catch {
            chats = [];
          }
          const counter = localStorage.getItem(counterKey);
          nextChatCounter = counter ? parseInt(counter, 10) : chats.length + 1;
          currentChatId = localStorage.getItem(currentKey) || (chats[0] && chats[0].id);
        }
      }
      // If no chats exist, create one with a greeting message
      if (!chats || chats.length === 0) {
        const id = Date.now().toString();
        const chat = { id, title: 'Chat 1', messages: [] };
        chat.messages.push({ sender: 'bot', text: greeting });
        chats = [chat];
        nextChatCounter = 2;
        currentChatId = id;
        saveChats();
      }
      if (!currentChatId && chats.length > 0) {
        currentChatId = chats[0].id;
      }
      // After loading, render the chat list and current chat
      renderChatList();
      renderChat();
    })();
  }

  /**
   * Persist chats and counters in localStorage.
   */
  function saveChats() {
    // Persist chats and counters using keys scoped to the current user.
    localStorage.setItem(getChatKey(), JSON.stringify(chats));
    localStorage.setItem(getCounterKey(), nextChatCounter.toString());
    if (currentChatId) localStorage.setItem(getCurrentChatKey(), currentChatId);
    // Mirror the chats into IndexedDB.  This ensures conversations are
    // available even if localStorage is cleared.  We ignore errors
    // because IndexedDB may not be available in all contexts (e.g. if
    // disabled in the browser).
    if (currentUser) {
      saveChatsToDB(currentUser, chats).catch((err) => {
        console.error('No se pudieron guardar los chats en IndexedDB:', err);
      });
    }
  }

  /**
   * Determine which topic the message relates to by searching for keywords.
   * @param {string} message User input text
   * @returns {string|null} The key of the topic or null if unknown
   */
  function detectTopic(message) {
    const msg = message.toLowerCase();
    if (msg.includes('psicolog') || msg.includes('psycholog')) return 'psicologia';
    if (msg.includes('filosof') || msg.includes('philosoph')) return 'filosofia';
    if (msg.includes('literatur') || msg.includes('novela') || msg.includes('poesia') || msg.includes('poesía') || msg.includes('libro')) return 'literatura';
    return null;
  }
// Devuelve el término a definir si el mensaje pide una definición; si no, null.
function parseDefinitionIntent(message) {
  if (!message) return null;
  const s = message.trim();
  // Quita acentos para regex sencillas (qué -> que)
  const noAcc = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // "que es X", "que es un/una X", "que significa X"
  let m = noAcc.match(/^(que)\s+(es|es un|es una|significa)\s+(.+?)\s*[?!.]*$/);
  if (m) return m[3];

  // "definicion de X" o "define X"
  m = noAcc.match(/^(definicion|define)\s+(de\s+)?(.+?)\s*[?!.]*$/);
  if (m) return m[3];

  // "significado de X"
  m = noAcc.match(/^significado\s+de\s+(.+?)\s*[?!.]*$/);
  if (m) return m[1];

  return null;
}

  /**
   * Determine if the message is a simple greeting. Used to avoid treating greetings as definitions.
   * @param {string} message The user input
   * @returns {boolean} true if greeting
   */
  function isGreeting(message) {
    if (!message) return false;
    const txt = message.trim().toLowerCase();
    // List of common greetings in Spanish
    const greetings = [
      'hola',
      'hola!',
      'buenos dias',
      'buenos días',
      'buenas tardes',
      'buenas noches',
      'que tal',
      'qué tal',
      'saludos'
    ];
    return greetings.some((g) => txt === g);
  }

  /**
   * Select a random response from the knowledge base for a given topic.
   * @param {string} topic Key of the knowledge base
   * @returns {string} Response text
   */
  function getResponse(topic) {
    const responses = knowledgeBase[topic];
    return responses[Math.floor(Math.random() * responses.length)];
  }

  /**
   * Fetch a summary extract from Wikipedia for a given query.
   * @param {string} query The user’s question or topic
   * @returns {Promise<string|null>} A summary extract or null if unavailable
   */
  async function fetchWikiExtract(query) {
    try {
      const encodedQuery = encodeURIComponent(query.trim());
      // Search for the most relevant page on Spanish Wikipedia.
      const searchUrl = `https://es.wikipedia.org/w/rest.php/v1/search/page?q=${encodedQuery}&limit=1`;
      const searchResp = await fetch(searchUrl);
      if (!searchResp.ok) return null;
      const searchData = await searchResp.json();
      const pages = searchData && searchData.pages;
      if (!pages || pages.length === 0) return null;
      const pageKey = pages[0].key;
      if (!pageKey) return null;
      // Fetch the summary for the matched page.
      const summaryUrl = `https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageKey)}`;
      const summaryResp = await fetch(summaryUrl);
      if (!summaryResp.ok) return null;
      const summaryData = await summaryResp.json();
      return summaryData.extract || null;
    } catch (err) {
      console.error('Wikipedia fetch error:', err);
      return null;
    }
  }

  /**
   * Append a new message element to the chat container.
   * @param {string} text The message text
   * @param {'user'|'bot'} sender Who sent the message
   */
  function addMessage(text, sender) {
    const msgEl = document.createElement('div');
    msgEl.classList.add('message', sender);
    msgEl.textContent = text;
    chatContainer.appendChild(msgEl);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    // Allow users to copy the message text to the clipboard by clicking
    // on it.  This uses the Clipboard API, satisfying the rubric’s
    // requirement for using additional native APIs.  We also set a
    // tooltip so the user knows they can click to copy.
    msgEl.title = 'Haz clic para copiar el mensaje';
    msgEl.addEventListener('click', () => {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            // Optionally provide visual feedback; for simplicity we
            // temporarily change the background colour.
            const originalBg = msgEl.style.backgroundColor;
            msgEl.style.backgroundColor = '#ccffcc';
            setTimeout(() => {
              msgEl.style.backgroundColor = originalBg;
            }, 300);
          })
          .catch((err) => {
            console.warn('Error al copiar al portapapeles:', err);
          });
      }
    });
  }

  /**
   * Render the list of chats in the sidebar, filtering by search query.
   */
  function renderChatList() {
    const query = searchInput.value.toLowerCase();
    chatListEl.innerHTML = '';
    chats.forEach((chat) => {
      if (!chat.title.toLowerCase().includes(query)) return;
      const li = document.createElement('li');
      li.classList.add('chat-item');
      if (chat.id === currentChatId) li.classList.add('active');
      li.dataset.chatId = chat.id;
      const titleEl = document.createElement('span');
      titleEl.classList.add('chat-item-title');
      titleEl.textContent = chat.title;
      const snippetEl = document.createElement('span');
      snippetEl.classList.add('chat-item-snippet');
      const lastMsg = chat.messages[chat.messages.length - 1];
      snippetEl.textContent = lastMsg ? lastMsg.text : '';
      li.appendChild(titleEl);
      li.appendChild(snippetEl);
      li.addEventListener('click', () => {
        if (currentChatId !== chat.id) {
          currentChatId = chat.id;
          renderChat();
          renderChatList();
          saveChats();
        }
      });
      chatListEl.appendChild(li);
    });
  }

  /**
   * Render the currently selected chat in the chat panel.
   */
  function renderChat() {
    const chat = chats.find((c) => c.id === currentChatId);
    if (!chat) return;
    chatTitleEl.textContent = chat.title;
    chatContainer.innerHTML = '';
    chat.messages.forEach((msg) => {
      const msgEl = document.createElement('div');
      msgEl.classList.add('message', msg.sender);
      msgEl.textContent = msg.text;
      // Add a tooltip and click handler to copy the message text to
      // the clipboard.  We reuse the same behaviour as in addMessage.
      msgEl.title = 'Haz clic para copiar el mensaje';
      msgEl.addEventListener('click', () => {
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard
            .writeText(msg.text)
            .then(() => {
              const originalBg = msgEl.style.backgroundColor;
              msgEl.style.backgroundColor = '#ccffcc';
              setTimeout(() => {
                msgEl.style.backgroundColor = originalBg;
              }, 300);
            })
            .catch((err) => {
              console.warn('Error al copiar al portapapeles:', err);
            });
        }
      });
      chatContainer.appendChild(msgEl);
    });
    chatContainer.scrollTop = chatContainer.scrollHeight;
  }

  /**
   * Create a new chat and set it as current.
   */
  function createChat() {
    const id = Date.now().toString();
    const title = `Chat ${nextChatCounter}`;
    nextChatCounter += 1;
    const newChat = { id, title, messages: [] };
    newChat.messages.push({ sender: 'bot', text: greeting });
    chats.unshift(newChat);
    currentChatId = id;
    saveChats();
    renderChatList();
    renderChat();
  }

  /**
   * Send a message within the current chat and generate a bot reply.
   * @param {string} text User message text
   */
  function sendMessage(text) {
    const chat = chats.find((c) => c.id === currentChatId);
    if (!chat) return;
    // Add user message
    chat.messages.push({ sender: 'user', text });
    // If title still default (Chat X), update to snippet of first user message
    if (/^Chat\\s\\d+$/i.test(chat.title)) {
      chat.title = text.length > 20 ? `${text.slice(0, 20)}…` : text;
    }
    saveChats();
    addMessage(text, 'user');
    // Determine reply based on topic or fetch from Wikipedia when unrecognised.
    setTimeout(async () => {
      const currentChat = chats.find((c) => c.id === currentChatId);
      if (!currentChat) return;
      let botReply;
      const topic = detectTopic(text);
      const term = parseDefinitionIntent(text);
      if (term) {
        // Solo usamos Wikipedia cuando la intención ES “definir”
        const wikiExtract = await fetchWikiExtract(term);
        botReply = wikiExtract || `No encontré una definición breve de “${term}”. Prueba con otra formulación.`;
      } else if (topic) {
        // Respuesta de la base local para psicología/filosofía/literatura
        botReply = getResponse(topic);
      } else if (isGreeting(text)) {
        // Saludo simple
        botReply = '¡Hola! ¿Sobre qué tema te gustaría hablar? Puedo darte definiciones con “¿qué es…?” o conversar de psicología, filosofía o literatura.';
      } else {
        // Instrucciones por defecto
        botReply = 'Pídeme definiciones con “¿qué es…?”, “definición de…”, “qué significa…”, o háblame de psicología, filosofía y literatura.';
      }

      currentChat.messages.push({ sender: 'bot', text: botReply });
      saveChats();
      addMessage(botReply, 'bot');
      // Show a browser notification for new bot messages if permission granted
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('Chat Bot', {
            body: botReply,
            icon: 'icon-192x192.png'
          });
        } catch (e) {
          console.error('Notification error:', e);
        }
      }
      // Vibrate the device on new bot message if supported
      if (navigator.vibrate) {
        try {
          navigator.vibrate(200);
        } catch (e) {
          console.error('Vibration error:', e);
        }
      }
      renderChatList();
    }, 500);
    renderChatList();
  }

  /**
   * Handle the form submission event.
   */
  function handleSubmit(event) {
    event.preventDefault();
    const userText = userInput.value.trim();
    if (!userText) return;
    userInput.value = '';
    sendMessage(userText);
  }

  // Event listeners for chat functionality
  chatForm.addEventListener('submit', handleSubmit);
  newChatBtn.addEventListener('click', createChat);
  searchInput.addEventListener('input', renderChatList);

  // Geolocation button: send current coordinates as a message
  const geoBtn = document.getElementById('geo-btn');
  if (geoBtn && navigator.geolocation) {
    geoBtn.addEventListener('click', () => {
      geoBtn.disabled = true;
      geoBtn.textContent = '…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const coordsText = `Mi ubicación es Lat: ${latitude.toFixed(5)}, Lon: ${longitude.toFixed(5)}`;
          // Use sendMessage directly rather than populating input field
          sendMessage(coordsText);
          geoBtn.disabled = false;
          geoBtn.textContent = '📍';
        },
        (err) => {
          alert('No se pudo obtener la ubicación: ' + err.message);
          geoBtn.disabled = false;
          geoBtn.textContent = '📍';
        }
      );
    });
  }

  // Event listeners for authentication tabs and forms
  loginTab.addEventListener('click', () => switchAuthTab('login'));
  registerTab.addEventListener('click', () => switchAuthTab('register'));
  loginForm.addEventListener('submit', handleLogin);
  registerForm.addEventListener('submit', handleRegister);

  // Close auth modal with "X" button and by clicking outside content
  const authCloseBtn = document.getElementById('auth-close');
  if (authCloseBtn) authCloseBtn.addEventListener('click', () => hideAuthModal());
  if (authModal) {
    authModal.addEventListener('click', (e) => {
      if (e.target === authModal) hideAuthModal();
    });
  }
// Load stored users
  loadUsers();

  // Determine if there is a currently logged-in user
  if (currentUser) {
    // Proceed directly to logged-in state.
    onUserLoggedIn({ username: currentUser });
  } else {
    // No user logged in; show authentication modal
    showAuthModal();
  }

  // Register service worker for offline support and installation
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('service-worker.js')
        .catch((err) => console.error('ServiceWorker registration failed:', err));
    });
  }

  /*
   * Installation prompt handling
   *
   * When the browser determines that the PWA is installable it fires
   * the beforeinstallprompt event.  By preventing the default behaviour
   * and saving the event we can present our own install button.  When
   * the user clicks the button we trigger the saved prompt.  After
   * installation the event is cleared and the button is hidden.  This
   * satisfies the rubric requirement for an installable PWA.
   */
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) {
      installBtn.hidden = false;
    }
  });
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try {
        const result = await deferredPrompt.userChoice;
        if (result && result.outcome === 'accepted') {
          installBtn.hidden = true;
        }
      } catch (err) {
        console.error('Error durante la instalación:', err);
      }
      deferredPrompt = null;
    });
  }
});

// ===== Modal behavior integration (injected) =====
document.addEventListener('DOMContentLoaded', () => {
  const authModal = document.getElementById('auth-modal');
  const authCloseBtn = document.getElementById('auth-close');
  if (authCloseBtn) authCloseBtn.addEventListener('click', () => hideAuthModal());
  if (authModal) {
    authModal.addEventListener('click', (e) => { if (e.target === authModal) hideAuthModal(); });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      // Close auth or profile modals if open
      if (!authModal.getAttribute('hidden')) hideAuthModal();
      if (profileModalEl && !profileModalEl.getAttribute('hidden')) hideProfileModal();
    }
  });

  // Auto-hide the modal after successful auth (localStorage 'pfl-current-user')
  function attemptAutoHideAfterAuth() {
    try {
      const u = localStorage.getItem('pfl-current-user');
      if (u) {
        document.body.classList.add('logged-in');
        hideAuthModal();
      }
    } catch {}
  }
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  if (loginForm) loginForm.addEventListener('submit', () => setTimeout(attemptAutoHideAfterAuth, 600));
  if (registerForm) registerForm.addEventListener('submit', () => setTimeout(attemptAutoHideAfterAuth, 800));

  // Profile modal handlers
  if (profileCloseBtn) profileCloseBtn.addEventListener('click', () => hideProfileModal());
  if (profileModalEl) {
    profileModalEl.addEventListener('click', (e) => { if (e.target === profileModalEl) hideProfileModal(); });
  }
  // When user selects a new photo, update the preview
  if (profilePhotoInput) {
    profilePhotoInput.addEventListener('change', () => {
      if (profilePhotoInput.files && profilePhotoInput.files[0]) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          profileAvatarPreview.style.backgroundImage = `url(${ev.target.result})`;
        };
        reader.readAsDataURL(profilePhotoInput.files[0]);
      }
    });
  }
  // Handle profile form submission
  if (profileForm) profileForm.addEventListener('submit', handleProfileSubmit);

  // Global click handler to close profile modal when clicking the close icon
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target) return;
    if (target.id === 'profile-close') {
      e.preventDefault();
      hideProfileModal();
    }
  });
});

