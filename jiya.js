const SUPABASE_URL = "https://sqxhlyrdknwuwafrgjcs.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_Cgv32Pj75QzhAicFJhCVCw_oljMobDS";

const supabaseConfigured =
    window.supabase &&
    SUPABASE_URL.startsWith("https://") &&
    SUPABASE_ANON_KEY.length > 20;

const supabaseClient = supabaseConfigured
    ? window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_ANON_KEY
    )
    : null;


// ========================================
// GENERAL FUNCTIONS
// ========================================

function getElement(id) {
    return document.getElementById(id);
}

function setMessage(message, type = "info") {
    const element = getElement("authMessage");
    if (!element) return;

    element.textContent = message;
    element.className = "message " + type;
}

function setAdminMessage(message, type = "info") {
    const element = getElement("adminMessage");
    if (!element) return;

    element.textContent = message;
    element.className = "message " + type;
}

function setFeatureMessage(id, message) {
    const element = getElement(id);
    if (element) element.textContent = message;
}

function requireSupabase() {
    if (!supabaseClient) {
        setMessage("Supabase is not connected.", "error");
        return false;
    }

    return true;
}

function setBusy(id, busy, busyText, normalText) {
    const button = getElement(id);
    if (!button) return;

    button.disabled = busy;
    button.textContent = busy ? busyText : normalText;
}

function formatMoney(amount, currency) {
    return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(Number(amount || 0)) + " " + currency;
}

function makeElement(tag, text, className) {
    const element = document.createElement(tag);

    if (text !== undefined && text !== null) {
        element.textContent = text;
    }

    if (className) {
        element.className = className;
    }

    return element;
}

function isAdmin() {
    return Boolean(
        currentProfile &&
        String(currentProfile.role || "").toLowerCase() === "admin"
    );
}

function getCurrentUser() {
    return supabaseClient.auth.getUser();
}


// ========================================
// PAGE NAVIGATION
// ========================================

function showSection(sectionId) {
    [
        "login",
        "register",
        "forgotPassword",
        "updatePassword"
    ].forEach(id => {
        const section = getElement(id);

        if (section) {
            section.classList.add("hidden");
        }
    });

    const selected = getElement(sectionId);

    if (selected) {
        selected.classList.remove("hidden");
    }
}

function showLogin() {
    showSection("login");
}

function showRegister() {
    showSection("register");
}

function showForgotPassword() {
    showSection("forgotPassword");
}

function hideDashboard() {
    const dashboard = getElement("dashboard");
    const adminPanel = getElement("adminPanel");

    if (dashboard) dashboard.style.display = "none";
    if (adminPanel) adminPanel.style.display = "none";
}


// ========================================
// ACCOUNT INFORMATION
// ========================================

let currentProfile = null;
let authCheckSequence = 0;
let supportConversationId = null;
let selectedAdminConversationId = null;
let oyaRefreshTimer = null;

async function loadAndAuthorizeUser(user) {
    const requestNumber = ++authCheckSequence;

    hideDashboard();

    if (!user) return;

    const { data: profile, error } = await supabaseClient
        .from("profiles")
        .select("id, full_name, role, approval_status")
        .eq("id", user.id)
        .maybeSingle();

    if (requestNumber !== authCheckSequence) return;

    if (error || !profile) {
        currentProfile = null;

        await supabaseClient.auth.signOut();

        showLogin();

        setMessage(
            "We could not verify your account. Please try again later.",
            "error"
        );

        return;
    }

    currentProfile = profile;

    const role = String(profile.role || "").toLowerCase();
    const status = String(profile.approval_status || "").toLowerCase();

    if (role === "admin" || status === "approved") {
        showDashboard(user, profile);
        return;
    }

    currentProfile = null;

    await supabaseClient.auth.signOut();

    showLogin();

    if (status === "pending") {
        setMessage(
            "Your registration is awaiting administrator approval.",
            "error"
        );
    } else if (status === "rejected") {
        setMessage(
            "Your registration was not approved. Please contact the administrator.",
            "error"
        );
    } else {
        setMessage(
            "Your account approval could not be verified.",
            "error"
        );
    }
}


// ========================================
// SHOW DASHBOARD
// ========================================

function showDashboard(user, profile) {
    const dashboard = getElement("dashboard");
    const adminPanel = getElement("adminPanel");

    if (!dashboard) return;

    const nameElement = getElement("userName");
    const emailElement = getElement("userEmail");

    if (nameElement) {
        nameElement.textContent =
            profile.full_name ||
            user.user_metadata?.full_name ||
            "User";
    }

    if (emailElement) {
        emailElement.textContent = user.email || "";
    }

    dashboard.style.display = "block";

    showSection("");

    setMessage("Welcome. Your account is active.", "success");

    if (isAdmin()) {
        if (adminPanel) adminPanel.style.display = "block";

        loadPendingUsers();
        loadPendingWithdrawals();
        loadAdminDeposits();
        loadAdminConversations();
    } else {
        if (adminPanel) adminPanel.style.display = "none";

        getUserSupportConversation();
        loadMyDeposits();
    }

    loadAccountBalances();
    loadTransactions();
    startOyaRefresh();
}


// ========================================
// REGISTRATION
// ========================================

const registerForm = getElement("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const fullName = getElement("fullName")?.value.trim();
        const country = getElement("country")?.value.trim();
        const email = getElement("registerEmail")?.value.trim();
        const password = getElement("registerPassword")?.value;

        if (!fullName || !country || !email || !password) {
            setMessage("Complete all registration fields.", "error");
            return;
        }

        if (password.length < 8) {
            setMessage(
                "Your password must contain at least 8 characters.",
                "error"
            );
            return;
        }

        setBusy("registerButton", true, "Creating Account...", "Register");

        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: fullName,
                    country
                }
            }
        });

        setBusy("registerButton", false, "Creating Account...", "Register");

        if (error) {
            setMessage(error.message, "error");
            return;
        }

        registerForm.reset();
        showLogin();

        setMessage(
            data.session
                ? "Registration successful. Your account is awaiting administrator approval."
                : "Registration received. Confirm your email and wait for administrator approval.",
            "success"
        );
    });
}


// ========================================
// LOGIN
// ========================================

const loginForm = getElement("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const email = getElement("loginEmail")?.value.trim();
        const password = getElement("loginPassword")?.value;

        if (!email || !password) {
            setMessage("Enter your email and password.", "error");
            return;
        }

        setBusy("loginButton", true, "Logging In...", "Log In");

        const { error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        setBusy("loginButton", false, "Logging In...", "Log In");

        if (error) {
            setMessage(error.message, "error");
        } else {
            setMessage("Login successful. Checking your account...", "success");
        }
    });
}


// ========================================
// ADMIN: PENDING REGISTRATIONS
// ========================================

async function loadPendingUsers() {
    if (!requireSupabase() || !isAdmin()) return;

    const list = getElement("pendingUsersList");
    if (!list) return;

    list.replaceChildren();
    setAdminMessage("Loading pending registrations...");

    const { data: users, error } = await supabaseClient
        .from("profiles")
        .select("id, full_name, created_at, approval_status")
        .eq("role", "user")
        .eq("approval_status", "pending")
        .order("created_at", { ascending: true });

    if (error) {
        setAdminMessage(error.message, "error");
        return;
    }

    if (!users || users.length === 0) {
        setAdminMessage("No pending registrations.", "success");
        return;
    }

    users.forEach(user => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement("p", "Name: " + (user.full_name || "Not provided")),
            makeElement("p", "User ID: " + user.id),
            makeElement(
                "p",
                "Registered: " +
                (user.created_at
                    ? new Date(user.created_at).toLocaleString()
                    : "Unavailable")
            )
        );

        const approve = makeElement("button", "Approve User");
        const reject = makeElement("button", "Reject User");

        approve.type = "button";
        reject.type = "button";

        approve.addEventListener("click", () =>
            updateUserApproval(user.id, "approved", approve, reject)
        );

        reject.addEventListener("click", () =>
            updateUserApproval(user.id, "rejected", reject, approve)
        );

        card.append(approve, reject);
        list.appendChild(card);
    });

    setAdminMessage(users.length + " pending registration(s).", "success");
}

async function updateUserApproval(userId, newStatus, clicked, other) {
    if (!requireSupabase() || !isAdmin()) return;

    clicked.disabled = true;
    other.disabled = true;
    clicked.textContent = "Processing...";

    const { error } = await supabaseClient.rpc(
        "admin_set_user_approval",
        {
            target_user_id: userId,
            new_status: newStatus
        }
    );

    if (error) {
        clicked.disabled = false;
        other.disabled = false;
        clicked.textContent =
            newStatus === "approved" ? "Approve User" : "Reject User";

        setAdminMessage(error.message, "error");
        return;
    }

    setAdminMessage("User " + newStatus + " successfully.", "success");
    await loadPendingUsers();
}

getElement("refreshPendingUsersButton")?.addEventListener(
    "click",
    loadPendingUsers
);


// ========================================
// ACCOUNT BALANCES
// ========================================

async function loadAccountBalances() {
    if (!requireSupabase()) return;

    const { data, error } = await supabaseClient.rpc(
        "get_account_balances"
    );

    if (error) {
        setFeatureMessage(
            "balanceMessage",
            "Could not load balances: " + error.message
        );
        return;
    }

    const rows = Array.isArray(data) ? data : data ? [data] : [];

    let usdBalance = 0;
    let ngnBalance = 0;

    rows.forEach(row => {
        const currency = String(row.currency || "").toUpperCase();

        if (currency === "USD") usdBalance = Number(row.balance || 0);
        if (currency === "NGN") ngnBalance = Number(row.balance || 0);
    });

    if (getElement("usdBalance")) {
        getElement("usdBalance").textContent =
            formatMoney(usdBalance, "USD");
    }

    if (getElement("ngnBalance")) {
        getElement("ngnBalance").textContent =
            formatMoney(ngnBalance, "NGN");
    }

    setFeatureMessage("balanceMessage", "Account balances updated.");
}


// ========================================
// TRANSACTION HISTORY
// ========================================

async function loadTransactions() {
    if (!requireSupabase()) return;

    const list = getElement("transactionsList");
    if (!list) return;

    const { data: userData } = await supabaseClient.auth.getUser();

    if (!userData.user) {
        list.textContent = "Please log in.";
        return;
    }

    list.replaceChildren();

    const { data, error } = await supabaseClient
        .from("account_transactions")
        .select("id, transaction_type, amount, currency, status, description, created_at")
        .eq("user_id", userData.user.id)
        .order("created_at", { ascending: false })
        .limit(50);

    if (error) {
        list.textContent = error.message;
        return;
    }

    if (!data || data.length === 0) {
        list.textContent = "No transactions found.";
        return;
    }

    data.forEach(item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement("p", "Type: " + item.transaction_type),
            makeElement(
                "p",
                "Amount: " + formatMoney(item.amount, item.currency)
            ),
            makeElement("p", "Status: " + item.status),
            makeElement("p", "Description: " + (item.description || "None")),
            makeElement(
                "p",
                "Date: " + new Date(item.created_at).toLocaleString()
            )
        );

        list.appendChild(card);
    });
}

getElement("refreshTransactionsButton")?.addEventListener(
    "click",
    loadTransactions
);


// ========================================
// USER: WITHDRAWAL REQUEST
// ========================================

const withdrawalForm = getElement("withdrawalForm");

if (withdrawalForm) {
    withdrawalForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const amount = Number(getElement("withdrawalAmount")?.value);
        const currency = getElement("withdrawalCurrency")?.value;

        if (!Number.isFinite(amount) || amount <= 0) {
            setFeatureMessage("withdrawalMessage", "Enter a valid amount.");
            return;
        }

        if (!["USD", "NGN"].includes(currency)) {
            setFeatureMessage("withdrawalMessage", "Select a valid currency.");
            return;
        }

        setBusy(
            "withdrawalButton",
            true,
            "Submitting...",
            "Request Withdrawal"
        );

        const { error } = await supabaseClient.rpc(
            "request_withdrawal",
            {
                p_amount: amount,
                p_currency: currency
            }
        );

        setBusy(
            "withdrawalButton",
            false,
            "Submitting...",
            "Request Withdrawal"
        );

        if (error) {
            setFeatureMessage("withdrawalMessage", error.message);
            return;
        }

        withdrawalForm.reset();

        setFeatureMessage(
            "withdrawalMessage",
            "Withdrawal request submitted for administrator review."
        );

        await loadAccountBalances();
        await loadTransactions();
    });
}


// ========================================
// ADMIN: CREDIT USER
// ========================================

const adminCreditForm = getElement("adminCreditForm");

if (adminCreditForm) {
    adminCreditForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase() || !isAdmin()) {
            setAdminMessage("Administrator access required.", "error");
            return;
        }

        const userId = getElement("adminUserId")?.value.trim();
        const amount = Number(getElement("creditAmount")?.value);
        const currency = getElement("creditCurrency")?.value;
        const description = getElement("creditDescription")?.value.trim();
        const reference =
            getElement("creditReference")?.value.trim() || null;

        if (!userId || !Number.isFinite(amount) || amount <= 0) {
            setAdminMessage("Enter a valid user ID and amount.", "error");
            return;
        }

        if (!["USD", "NGN"].includes(currency) || !description) {
            setAdminMessage(
                "Select a currency and enter a description.",
                "error"
            );
            return;
        }

        if (!confirm("Have you verified this payment before crediting?")) {
            return;
        }

        setBusy("adminCreditButton", true, "Processing...", "Add Funds");

        const { error } = await supabaseClient.rpc(
            "admin_credit_account",
            {
                p_user_id: userId,
                p_amount: amount,
                p_currency: currency,
                p_description: description,
                p_reference: reference
            }
        );

        setBusy("adminCreditButton", false, "Processing...", "Add Funds");

        if (error) {
            setAdminMessage("Credit failed: " + error.message, "error");
            return;
        }

        adminCreditForm.reset();

        setFeatureMessage(
            "creditMessage",
            "Account credit recorded successfully."
        );

        setAdminMessage("Account credited successfully.", "success");

        await loadAccountBalances();
        await loadTransactions();
    });
}


// ========================================
// ADMIN: DEBIT USER / MANUAL FEES
// ========================================

const adminDebitForm = getElement("adminDebitForm");

if (adminDebitForm) {
    adminDebitForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase() || !isAdmin()) {
            setFeatureMessage("debitMessage", "Administrator access required.");
            return;
        }

        const userId = getElement("debitUserId")?.value.trim();
        const amount = Number(getElement("debitAmount")?.value);
        const currency = getElement("debitCurrency")?.value;
        const debitType = getElement("debitType")?.value;
        const description =
            getElement("debitDescription")?.value.trim();

        if (!userId || !Number.isFinite(amount) || amount <= 0) {
            setFeatureMessage("debitMessage", "Enter a valid user ID and amount.");
            return;
        }

        if (!["USD", "NGN"].includes(currency)) {
            setFeatureMessage("debitMessage", "Select a valid currency.");
            return;
        }

        if (!debitType || !description) {
            setFeatureMessage(
                "debitMessage",
                "Select the debit type and enter a description."
            );
            return;
        }

        if (!confirm(
            "Confirm this manual debit or fee deduction?"
        )) {
            return;
        }

        setBusy(
            "adminDebitButton",
            true,
            "Processing...",
            "Debit Account"
        );

        const { error } = await supabaseClient.rpc(
            "admin_debit_account",
            {
                p_user_id: userId,
                p_amount: amount,
                p_currency: currency,
                p_debit_type: debitType,
                p_description: description
            }
        );

        setBusy(
            "adminDebitButton",
            false,
            "Processing...",
            "Debit Account"
        );

        if (error) {
            setFeatureMessage(
                "debitMessage",
                "Debit was not completed: " + error.message
            );
            return;
        }

        adminDebitForm.reset();

        setFeatureMessage(
            "debitMessage",
            "Debit recorded successfully."
        );

        await loadAccountBalances();
        await loadTransactions();
    });
}


// ========================================
// ADMIN: WITHDRAWAL REQUESTS
// ========================================

async function loadPendingWithdrawals() {
    if (!requireSupabase() || !isAdmin()) return;

    const list = getElement("pendingWithdrawalsList");
    if (!list) return;

    list.replaceChildren();

    setFeatureMessage(
        "withdrawalAdminMessage",
        "Loading withdrawal requests..."
    );

    const { data, error } = await supabaseClient
        .from("account_transactions")
        .select("id, user_id, amount, currency, status, description, reference, created_at")
        .eq("transaction_type", "debit")
        .in("status", ["pending", "approved"])
        .order("created_at", { ascending: true });

    if (error) {
        setFeatureMessage("withdrawalAdminMessage", error.message);
        return;
    }

    if (!data || data.length === 0) {
        setFeatureMessage("withdrawalAdminMessage", "No pending withdrawals.");
        return;
    }

    data.forEach(item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement("p", "User ID: " + item.user_id),
            makeElement(
                "p",
                "Amount: " + formatMoney(item.amount, item.currency)
            ),
            makeElement("p", "Status: " + item.status),
            makeElement(
                "p",
                "Date: " + new Date(item.created_at).toLocaleString()
            )
        );

        if (item.status === "pending") {
            const approve = makeElement("button", "Approve");
            const reject = makeElement("button", "Reject");

            approve.type = "button";
            reject.type = "button";

            approve.addEventListener("click", () =>
                reviewWithdrawal(item.id, "approve")
            );

            reject.addEventListener("click", () =>
                reviewWithdrawal(item.id, "reject")
            );

            card.append(approve, reject);
        }

        if (item.status === "approved") {
            const paid = makeElement("button", "Mark as Paid");
            paid.type = "button";

            paid.addEventListener("click", () =>
                completeWithdrawal(item.id)
            );

            card.appendChild(paid);
        }

        list.appendChild(card);
    });

    setFeatureMessage(
        "withdrawalAdminMessage",
        data.length + " withdrawal request(s) found."
    );
}

async function reviewWithdrawal(transactionId, decision) {
    if (!requireSupabase() || !isAdmin()) return;

    if (!confirm("Are you sure you want to " + decision + " this withdrawal?")) {
        return;
    }

    const { error } = await supabaseClient.rpc(
        "admin_review_withdrawal",
        {
            p_transaction_id: transactionId,
            p_decision: decision
        }
    );

    if (error) {
        setFeatureMessage("withdrawalAdminMessage", error.message);
        return;
    }

    setFeatureMessage(
        "withdrawalAdminMessage",
        "Withdrawal " + decision + " successfully."
    );

    await loadPendingWithdrawals();
}

async function completeWithdrawal(transactionId) {
    if (!requireSupabase() || !isAdmin()) return;

    const reference = prompt("Enter the verified payment reference:");

    if (!reference || !reference.trim()) return;

    if (!confirm("Have you actually sent and verified the payment?")) {
        return;
    }

    const { error } = await supabaseClient.rpc(
        "admin_complete_withdrawal",
        {
            p_transaction_id: transactionId,
            p_payment_reference: reference.trim()
        }
    );

    if (error) {
        setFeatureMessage("withdrawalAdminMessage", error.message);
        return;
    }

    setFeatureMessage(
        "withdrawalAdminMessage",
        "Withdrawal marked as paid."
    );

    await loadPendingWithdrawals();
    await loadTransactions();
    await loadAccountBalances();
}

getElement("refreshPendingWithdrawalsButton")?.addEventListener(
    "click",
    loadPendingWithdrawals
);


// ========================================
// IMAGE UPLOAD HELPER
// ========================================

async function uploadOyaImage(file, bucket, userId) {
    if (!file) return null;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        throw new Error("Only JPG, PNG and WEBP images are allowed.");
    }

    if (file.size > 5 * 1024 * 1024) {
        throw new Error("Image must not exceed 5MB.");
    }

    const safeName = file.name
        .replace(/[^a-zA-Z0-9._-]/g, "_");

    const path =
        userId + "/" + Date.now() + "-" + safeName;

    const { error } = await supabaseClient.storage
        .from(bucket)
        .upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
        });

    if (error) throw error;

    return path;
}

async function getOyaImageUrl(bucket, path) {
    if (!path) return null;

    const { data, error } = await supabaseClient.storage
        .from(bucket)
        .createSignedUrl(path, 3600);

    if (error) return null;

    return data.signedUrl;
}


// ========================================
// USER: SUBMIT DEPOSIT REQUEST
// ========================================

const depositForm = getElement("depositForm");

if (depositForm) {
    depositForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const { data: userData } = await getCurrentUser();
        const user = userData.user;

        if (!user) {
            setFeatureMessage("depositMessage", "Please log in.");
            return;
        }

        const amount = Number(getElement("depositAmount")?.value);
        const currency = getElement("depositCurrency")?.value;
        const file = getElement("depositProof")?.files?.[0];

        if (!Number.isFinite(amount) || amount <= 0) {
            setFeatureMessage("depositMessage", "Enter a valid deposit amount.");
            return;
        }

        if (!["USD", "NGN"].includes(currency)) {
            setFeatureMessage("depositMessage", "Select a valid currency.");
            return;
        }

        if (!file) {
            setFeatureMessage(
                "depositMessage",
                "Please upload your payment proof image."
            );
            return;
        }

        setBusy(
            "depositButton",
            true,
            "Submitting...",
            "Submit Deposit"
        );

        try {
            const proofPath = await uploadOyaImage(
                file,
                "deposit-proofs",
                user.id
            );

            const { error } = await supabaseClient
                .from("deposit_requests")
                .insert({
                    user_id: user.id,
                    amount,
                    currency,
                    proof_path: proofPath,
                    status: "pending"
                });

            if (error) throw error;

            depositForm.reset();

            setFeatureMessage(
                "depositMessage",
                "Deposit request submitted. Await administrator review."
            );

            await loadMyDeposits();

        } catch (error) {
            setFeatureMessage(
                "depositMessage",
                "Deposit submission failed: " + error.message
            );
        }

        setBusy(
            "depositButton",
            false,
            "Submitting...",
            "Submit Deposit"
        );
    });
}


// ========================================
// USER: VIEW OWN DEPOSITS
// ========================================

async function loadMyDeposits() {
    if (!requireSupabase()) return;

    const list = getElement("myDepositsList");
    if (!list) return;

    const { data: userData } = await getCurrentUser();

    if (!userData.user) return;

    list.replaceChildren();

    const { data, error } = await supabaseClient
        .from("deposit_requests")
        .select("id, amount, currency, status, admin_note, created_at")
        .eq("user_id", userData.user.id)
        .order("created_at", { ascending: false });

    if (error) {
        list.textContent = error.message;
        return;
    }

    if (!data || data.length === 0) {
        list.textContent = "You have no deposit requests.";
        return;
    }

    data.forEach(item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement(
                "p",
                "Amount: " + formatMoney(item.amount, item.currency)
            ),
            makeElement("p", "Status: " + item.status),
            makeElement("p", "Admin note: " + (item.admin_note || "None")),
            makeElement(
                "p",
                "Date: " + new Date(item.created_at).toLocaleString()
            )
        );

        list.appendChild(card);
    });
}


// ========================================
// ADMIN: VIEW DEPOSIT REQUESTS
// ========================================

async function loadAdminDeposits() {
    if (!requireSupabase() || !isAdmin()) return;

    const list = getElement("adminDepositsList");
    if (!list) return;

    list.replaceChildren();

    const { data, error } = await supabaseClient
        .from("deposit_requests")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: true });

    if (error) {
        list.textContent = error.message;
        return;
    }

    if (!data || data.length === 0) {
        list.textContent = "No pending deposit requests.";
        return;
    }

    data.forEach(item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement("p", "User ID: " + item.user_id),
            makeElement(
                "p",
                "Amount: " + formatMoney(item.amount, item.currency)
            ),
            makeElement(
                "p",
                "Submitted: " + new Date(item.created_at).toLocaleString()
            )
        );

        const imageButton = makeElement("button", "View Payment Proof");
        imageButton.type = "button";

        imageButton.addEventListener("click", async () => {
            const url = await getOyaImageUrl(
                "deposit-proofs",
                item.proof_path
            );

            if (url) {
                window.open(url, "_blank", "noopener");
            } else {
                alert("Could not open payment proof.");
            }
        });

        const approve = makeElement("button", "Approve Deposit");
        const reject = makeElement("button", "Reject Deposit");

        approve.type = "button";
        reject.type = "button";

        approve.addEventListener("click", () =>
            reviewDeposit(item.id, "approved")
        );

        reject.addEventListener("click", () =>
            reviewDeposit(item.id, "rejected")
        );

        card.append(imageButton, approve, reject);
        list.appendChild(card);
    });
}


// ========================================
// ADMIN: REVIEW DEPOSIT
// ========================================

async function reviewDeposit(depositId, decision) {
    if (!requireSupabase() || !isAdmin()) return;

    if (!["approved", "rejected"].includes(decision)) return;

    if (!confirm(
        "Have you checked the payment proof before " + decision + " this deposit?"
    )) {
        return;
    }

    const note = prompt("Optional administrator note:") || "";

    const { data: userData } = await getCurrentUser();

    const { error } = await supabaseClient
        .from("deposit_requests")
        .update({
            status: decision,
            admin_note: note,
            reviewed_by: userData.user.id,
            reviewed_at: new Date().toISOString()
        })
        .eq("id", depositId)
        .eq("status", "pending");

    if (error) {
        setAdminMessage(
            "Deposit review failed: " + error.message,
            "error"
        );
        return;
    }

    setAdminMessage(
        "Deposit request marked " + decision + ".",
        "success"
    );

    await loadAdminDeposits();
}

getElement("refreshDepositsButton")?.addEventListener(
    "click",
    loadAdminDeposits
);


// ========================================
// USER: GET OR CREATE SUPPORT CONVERSATION
// ========================================

async function getUserSupportConversation() {
    if (!requireSupabase() || isAdmin()) return null;

    const { data: userData } = await getCurrentUser();

    if (!userData.user) return null;

    const { data: existing, error } = await supabaseClient
        .from("support_conversations")
        .select("id")
        .eq("user_id", userData.user.id)
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        setFeatureMessage("supportMessage", error.message);
        return null;
    }

    if (existing) {
        supportConversationId = existing.id;
        await loadSupportMessages();
        return existing.id;
    }

    const { data: created, error: createError } = await supabaseClient
        .from("support_conversations")
        .insert({
            user_id: userData.user.id,
            subject: "Customer Support",
            status: "open"
        })
        .select("id")
        .single();

    if (createError) {
        setFeatureMessage("supportMessage", createError.message);
        return null;
    }

    supportConversationId = created.id;

    await loadSupportMessages();

    return created.id;
}


// ========================================
// USER: LOAD SUPPORT MESSAGES
// ========================================

async function loadSupportMessages() {
    if (!requireSupabase() || !supportConversationId) return;

    const list = getElement("supportMessages");
    if (!list) return;

    const { data, error } = await supabaseClient
        .from("support_messages")
        .select("id, sender_id, message, attachment_path, created_at")
        .eq("conversation_id", supportConversationId)
        .order("created_at", { ascending: true });

    if (error) {
        list.textContent = error.message;
        return;
    }

    list.replaceChildren();

    if (!data || data.length === 0) {
        list.textContent = "Start a conversation with support.";
        return;
    }

    data.forEach(async item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement(
                "p",
                item.sender_id === currentProfile.id
                    ? "You"
                    : "Administrator"
            ),
            makeElement("p", item.message || ""),
            makeElement(
                "small",
                new Date(item.created_at).toLocaleString()
            )
        );

        if (item.attachment_path) {
            const url = await getOyaImageUrl(
                "support-attachments",
                item.attachment_path
            );

            if (url) {
                const image = document.createElement("img");
                image.src = url;
                image.alt = "Support attachment";
                image.style.maxWidth = "200px";
                image.style.height = "auto";
                card.appendChild(image);
            }
        }

        list.appendChild(card);
    });
}


// ========================================
// USER: SEND SUPPORT MESSAGE
// ========================================

const supportForm = getElement("supportForm");

if (supportForm) {
    supportForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const { data: userData } = await getCurrentUser();
        const user = userData.user;

        if (!user) {
            setFeatureMessage("supportMessage", "Please log in.");
            return;
        }

        const message = getElement("supportText")?.value.trim() || "";
        const file = getElement("supportImage")?.files?.[0];

        if (!message && !file) {
            setFeatureMessage(
                "supportMessage",
                "Enter a message or select an image."
            );
            return;
        }

        setBusy(
            "supportButton",
            true,
            "Sending...",
            "Send Message"
        );

        try {
            let conversationId = supportConversationId;

            if (!conversationId) {
                conversationId = await getUserSupportConversation();
            }

            if (!conversationId) {
                throw new Error("Could not open support conversation.");
            }

            let attachmentPath = null;

            if (file) {
                attachmentPath = await uploadOyaImage(
                    file,
                    "support-attachments",
                    user.id
                );
            }

            const { error } = await supabaseClient
                .from("support_messages")
                .insert({
                    conversation_id: conversationId,
                    sender_id: user.id,
                    message: message || null,
                    attachment_path: attachmentPath
                });

            if (error) throw error;

            supportForm.reset();

            setFeatureMessage(
                "supportMessage",
                "Message sent successfully."
            );

            await loadSupportMessages();

        } catch (error) {
            setFeatureMessage(
                "supportMessage",
                "Message failed: " + error.message
            );
        }

        setBusy(
            "supportButton",
            false,
            "Sending...",
            "Send Message"
        );
    });
}


// ========================================
// ADMIN: LOAD SUPPORT CONVERSATIONS
// ========================================

async function loadAdminConversations() {
    if (!requireSupabase() || !isAdmin()) return;

    const list = getElement("adminConversations");
    if (!list) return;

    list.replaceChildren();

    const { data, error } = await supabaseClient
        .from("support_conversations")
        .select("id, user_id, subject, status, created_at")
        .order("created_at", { ascending: false });

    if (error) {
        list.textContent = error.message;
        return;
    }

    if (!data || data.length === 0) {
        list.textContent = "No support conversations.";
        return;
    }

    data.forEach(item => {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement("p", "Customer ID: " + item.user_id),
            makeElement("p", "Subject: " + item.subject),
            makeElement("p", "Status: " + item.status)
        );

        const openButton = makeElement("button", "Open Conversation");
        openButton.type = "button";

        openButton.addEventListener("click", async () => {
            selectedAdminConversationId = item.id;
            await loadAdminChatMessages();
        });

        card.appendChild(openButton);
        list.appendChild(card);
    });
}


// ========================================
// ADMIN: LOAD SELECTED CHAT
// ========================================

async function loadAdminChatMessages() {
    if (
        !requireSupabase() ||
        !isAdmin() ||
        !selectedAdminConversationId
    ) {
        return;
    }

    const list = getElement("adminChatMessages");
    if (!list) return;

    list.replaceChildren();

    const { data, error } = await supabaseClient
        .from("support_messages")
        .select("id, sender_id, message, attachment_path, created_at")
        .eq("conversation_id", selectedAdminConversationId)
        .order("created_at", { ascending: true });

    if (error) {
        list.textContent = error.message;
        return;
    }

    if (!data || data.length === 0) {
        list.textContent = "No messages in this conversation.";
        return;
    }

    for (const item of data) {
        const card = makeElement("div", null, "card");

        card.append(
            makeElement(
                "p",
                item.sender_id === currentProfile.id
                    ? "Administrator"
                    : "Customer"
            ),
            makeElement("p", item.message || ""),
            makeElement(
                "small",
                new Date(item.created_at).toLocaleString()
            )
        );

        if (item.attachment_path) {
            const url = await getOyaImageUrl(
                "support-attachments",
                item.attachment_path
            );

            if (url) {
                const image = document.createElement("img");
                image.src = url;
                image.alt = "Chat attachment";
                image.style.maxWidth = "200px";
                image.style.height = "auto";
                card.appendChild(image);
            }
        }

        list.appendChild(card);
    }
}


// ========================================
// ADMIN: REPLY TO CUSTOMER
// ========================================

const adminReplyForm = getElement("adminReplyForm");

if (adminReplyForm) {
    adminReplyForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase() || !isAdmin()) {
            setFeatureMessage(
                "adminReplyMessage",
                "Administrator access required."
            );
            return;
        }

        if (!selectedAdminConversationId) {
            setFeatureMessage(
                "adminReplyMessage",
                "Open a customer conversation first."
            );
            return;
        }

        const message = getElement("adminReplyText")?.value.trim() || "";
        const file = getElement("adminReplyImage")?.files?.[0];

        if (!message && !file) {
            setFeatureMessage(
                "adminReplyMessage",
                "Enter a reply or select an image."
            );
            return;
        }

        try {
            let attachmentPath = null;

            if (file) {
                attachmentPath = await uploadOyaImage(
                    file,
                    "support-attachments",
                    currentProfile.id
                );
            }

            const { error } = await supabaseClient
                .from("support_messages")
                .insert({
                    conversation_id: selectedAdminConversationId,
                    sender_id: currentProfile.id,
                    message: message || null,
                    attachment_path: attachmentPath
                });

            if (error) throw error;

            adminReplyForm.reset();

            setFeatureMessage(
                "adminReplyMessage",
                "Reply sent successfully."
            );

            await loadAdminChatMessages();

        } catch (error) {
            setFeatureMessage(
                "adminReplyMessage",
                "Reply failed: " + error.message
            );
        }
    });
}


// ========================================
// REFRESH OYA FEATURES
// ========================================

function startOyaRefresh() {
    if (oyaRefreshTimer) {
        clearInterval(oyaRefreshTimer);
    }

    oyaRefreshTimer = setInterval(async () => {
        if (!supabaseClient) return;

        const { data } = await supabaseClient.auth.getSession();

        if (!data.session) {
            clearInterval(oyaRefreshTimer);
            oyaRefreshTimer = null;
            return;
        }

        if (isAdmin()) {
            await loadAdminDeposits();
            await loadAdminConversations();
        } else {
            await loadMyDeposits();

            if (supportConversationId) {
                await loadSupportMessages();
            }
        }
    }, 15000);
}


// ========================================
// FORGOT PASSWORD
// ========================================

getElement("forgotPasswordLink")?.addEventListener(
    "click",
    function(event) {
        event.preventDefault();
        showForgotPassword();
    }
);

const forgotForm = getElement("forgotPasswordForm");

if (forgotForm) {
    forgotForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const email = getElement("resetEmail")?.value.trim();

        if (!email) {
            setMessage("Enter your email address.", "error");
            return;
        }

        const redirectTo =
            window.location.origin + window.location.pathname;

        setBusy(
            "sendResetButton",
            true,
            "Sending Link...",
            "Send Reset Link"
        );

        const { error } = await supabaseClient.auth
            .resetPasswordForEmail(email, {
                redirectTo
            });

        setBusy(
            "sendResetButton",
            false,
            "Sending Link...",
            "Send Reset Link"
        );

        setMessage(
            error
                ? error.message
                : "If an account matches that email, a reset link will be sent.",
            error ? "error" : "success"
        );
    });
}


// ========================================
// NAVIGATION LINKS
// ========================================

getElement("backToLoginFromForgot")?.addEventListener(
    "click",
    function(event) {
        event.preventDefault();
        showLogin();
    }
);

getElement("showRegisterLink")?.addEventListener(
    "click",
    function(event) {
        event.preventDefault();
        showRegister();
    }
);

getElement("showLoginLink")?.addEventListener(
    "click",
    function(event) {
        event.preventDefault();
        showLogin();
    }
);


// ========================================
// UPDATE PASSWORD
// ========================================

const updatePasswordForm = getElement("updatePasswordForm");

if (updatePasswordForm) {
    updatePasswordForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        if (!requireSupabase()) return;

        const password = getElement("newPassword")?.value;
        const confirmPassword = getElement("confirmPassword")?.value;

        if (!password || password.length < 8) {
            setMessage(
                "Password must contain at least 8 characters.",
                "error"
            );
            return;
        }

        if (password !== confirmPassword) {
            setMessage("Passwords do not match.", "error");
            return;
        }

        setBusy(
            "updatePasswordButton",
            true,
            "Updating...",
            "Update Password"
        );

        const { error } = await supabaseClient.auth.updateUser({
            password
        });

        setBusy(
            "updatePasswordButton",
            false,
            "Updating...",
            "Update Password"
        );

        if (error) {
            setMessage(error.message, "error");
            return;
        }

        updatePasswordForm.reset();

        await supabaseClient.auth.signOut();

        showLogin();

        setMessage(
            "Password updated successfully. You can now log in.",
            "success"
        );
    });
}


// ========================================
// LOGOUT
// ========================================

async function logoutUser() {
    if (!requireSupabase()) return;

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        setMessage(error.message, "error");
        return;
    }

    currentProfile = null;
    supportConversationId = null;
    selectedAdminConversationId = null;

    if (oyaRefreshTimer) {
        clearInterval(oyaRefreshTimer);
        oyaRefreshTimer = null;
    }

    hideDashboard();
    showLogin();

    setMessage("You have successfully logged out.", "success");
}

window.logoutUser = logoutUser;
window.showLogin = showLogin;
window.showRegister = showRegister;
window.showForgotPassword = showForgotPassword;


// ========================================
// SUPABASE AUTHENTICATION LISTENER
// ========================================

if (supabaseClient) {
    supabaseClient.auth.onAuthStateChange(
        function(event, session) {
            if (event === "SIGNED_OUT") {
                authCheckSequence++;
                currentProfile = null;
                supportConversationId = null;
                selectedAdminConversationId = null;

                if (oyaRefreshTimer) {
                    clearInterval(oyaRefreshTimer);
                    oyaRefreshTimer = null;
                }

                hideDashboard();
                return;
            }

            if (event === "PASSWORD_RECOVERY") {
                showSection("updatePassword");

                setMessage(
                    "Enter and confirm your new password.",
                    "success"
                );

                return;
            }

            if (session && session.user) {
                const user = session.user;

                setTimeout(() => {
                    loadAndAuthorizeUser(user);
                }, 0);
            }
        }
    );

    supabaseClient.auth.getSession().then(({ data, error }) => {
        if (error) {
            setMessage(error.message, "error");
            return;
        }

        if (data.session?.user) {
            loadAndAuthorizeUser(data.session.user);
        }
    });

} else {
    setMessage(
        "Supabase is not connected. Check your connection settings.",
        "error"
    );
}