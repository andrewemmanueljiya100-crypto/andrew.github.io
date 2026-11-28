// ======================================
// CRYPTO INVESTMENT - PAYMENT SYSTEM
// ======================================

const SUPABASE_URL =
"https://sqxhlyrdknwuwafrgjcs.supabase.co";

const SUPABASE_ANON_KEY =
"sb_publishable_Cgv32Pj75QzhAicFJhCVCw_oljMobDS";

const paymentSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

// ======================================
// CHECK CUSTOMER LOGIN
// ======================================

const loginStatus = document.getElementById("loginStatus");
const paymentForm = document.getElementById("paymentForm");
const paymentMessage = document.getElementById("paymentMessage");
const paymentButton = document.getElementById("paymentButton");

let currentUser = null;

async function checkPaymentLogin() {

    const { data, error } =
        await paymentSupabase.auth.getUser();

    if (error || !data.user) {

        currentUser = null;

        loginStatus.innerHTML =
            "Please log in to your OYA CRYPTO account before making an investment payment.";

        paymentForm.style.display = "none";

        return;
    }

    currentUser = data.user;

    document.getElementById("email").value =
        currentUser.email || "";

    loginStatus.innerHTML =
        "Account verified. You can submit your payment request.";

    paymentForm.style.display = "block";
}

checkPaymentLogin();

// ======================================
// SUBMIT INVESTMENT PAYMENT REQUEST
// ======================================

paymentForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    if (!currentUser) {

        paymentMessage.textContent =
            "Please log in before continuing.";

        return;
    }

    const fullName =
        document.getElementById("fullName").value.trim();

    const amount =
        Number(document.getElementById("investmentAmount").value);

    const currency =
        document.getElementById("currency").value;

    const paymentMethod =
        document.getElementById("paymentMethod").value;

    if (!fullName || !Number.isFinite(amount) || amount <= 0 ||
        !currency || !paymentMethod) {

        paymentMessage.textContent =
            "Please complete all fields correctly.";

        return;
    }

    paymentButton.disabled = true;

    paymentButton.textContent = "Submitting...";

    paymentMessage.textContent = "";

    try {

        const { data: authData, error: authError } =
            await paymentSupabase.auth.getUser();

        if (authError || !authData.user ||
            authData.user.id !== currentUser.id) {

            throw new Error("Your login session has expired. Please log in again.");
        }

        const { error } = await paymentSupabase
            .from("investment_payment_requests")
            .insert({

                user_id: currentUser.id,

                full_name: fullName,

                email: currentUser.email,

                amount: amount,

                currency: currency,

                payment_method: paymentMethod,

                status: "pending"

            });

        if (error) {
            throw error;
        }

        paymentMessage.style.color = "#00d9a5";

        paymentMessage.textContent =
            "Payment request submitted successfully! Status: PENDING.";

        paymentForm.reset();

        document.getElementById("email").value =
            currentUser.email || "";

    } catch (error) {

        paymentMessage.style.color = "#ff7777";

        paymentMessage.textContent =
            error.message || "Payment request failed.";

    } finally {

        paymentButton.disabled = false;

        paymentButton.textContent =
            "Submit Payment Request";
    }

});