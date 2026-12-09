const form = document.querySelector("#login-form");
const button = form.querySelector("button");
const statusText = document.querySelector("#status");
const logoutButton = document.querySelector("#logout-button");
const wishlist = document.querySelector("#wishlist");
const wishList = document.querySelector("#wish-list");
const wishForm = document.querySelector("#wish-form");
const addWishButton = wishForm.querySelector('button[type="submit"]');
const wishStatus = document.querySelector("#wish-status");
const wishlistTabs = document.querySelector("#wishlist-tabs");
const myWishlistTab = document.querySelector("#my-wishlist-tab");
const familyWishesTab = document.querySelector("#family-wishes-tab");
const familySection = document.querySelector("#family-wishlists");
const familyStatus = document.querySelector("#family-status");
const familyLists = document.querySelector("#family-lists");

let familyRequest = null;
let sessionView = new AbortController();

function renderWishPhoto(wish) {
    const container = document.createElement("div");
    const photoUrl = `/api/me/wishes/${wish.id}/photo`;

    const image = document.createElement("img");
    image.alt = `Photo for ${wish.description}`;
    image.loading = "lazy";
    image.style.maxWidth = "min(100%, 20rem)";
    image.style.height = "auto";
    image.hidden = !wish.has_photo;
    if (wish.has_photo) image.src = photoUrl;

    const label = document.createElement("label");
    const labelText = document.createElement("span");
    labelText.textContent = wish.has_photo ? "Replace photo " : "Add a photo ";

    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/jpeg,image/png,image/webp";
    label.append(labelText, picker);

    const controls = document.createElement("p");
    controls.append(label);

    const status = document.createElement("p");
    status.setAttribute("role", "status");

    picker.addEventListener("change", async () => {
        const file = picker.files[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            status.textContent = "Choose a photo of 5 MiB or less.";
            picker.value = "";
            return;
        }

        const { signal } = sessionView;
        picker.disabled = true;
        status.textContent = "Uploading photo…";

        try {
            const response = await fetch(photoUrl, {
                method: "PUT",
                body: file,
                signal,
            });

            if (response.status === 401) {
                await loadSession();
                return;
            }

            if (!response.ok) {
                const result = await response.json();
                status.textContent = result.message ?? "Could not upload the photo.";
                return;
            }

            if (signal.aborted) return;

            // A fresh URL makes the browser reload an already displayed photo.
            image.src = `${photoUrl}?v=${crypto.randomUUID()}`;
            image.hidden = false;
            labelText.textContent = "Replace photo ";
            status.textContent = "Photo saved.";
        } catch {
            if (!signal.aborted) {
                status.textContent = "Could not confirm the upload. Refresh to check the photo.";
            }
        } finally {
            picker.value = "";
            picker.disabled = false;
        }
    });

    container.append(image, controls, status);
    return container;
}

function renderWishDetails(wish) {
    const item = document.createElement("li");

    const title = document.createElement("strong");
    title.textContent = wish.description;
    item.append(title);

    if (wish.link) {
        const link = document.createElement("a");
        link.href = wish.link;
        link.textContent = "View gift";
        item.append(" · ", link);
    }

    if (wish.comment) {
        const comment = document.createElement("p");
        comment.textContent = wish.comment;
        item.append(comment);
    }

    return item;
}

function renderWish(wish) {
    const item = renderWishDetails(wish);
    item.append(renderWishPhoto(wish));
    return item;
}

function renderFamilyWish(wish, participantId) {
    const item = renderWishDetails(wish);

    if (wish.has_photo) {
        const image = document.createElement("img");
        image.src = `/api/participants/${participantId}/wishes/${wish.id}/photo`;
        image.alt = `Photo for ${wish.description}`;
        image.loading = "lazy";
        image.style.maxWidth = "min(100%, 20rem)";
        image.style.height = "auto";
        item.append(image);
    }

    return item;
}

async function loadWishes(signal) {
    wishStatus.textContent = "Loading your wishes…";

    try {
        const response = await fetch("/api/me/wishes", {
            cache: "no-store",
            signal,
        });

        if (response.status === 401) {
            await loadSession();
            return;
        }
        if (!response.ok) throw new Error("Wishlist lookup failed");

        const { wishes } = await response.json();
        if (signal.aborted) return;

        wishList.replaceChildren(...wishes.map(renderWish));
        wishStatus.textContent = wishes.length ? "" : "Your wishlist is empty.";
        addWishButton.disabled = false;
    } catch {
        if (!signal.aborted) {
            wishStatus.textContent = "Could not load your wishlist. Refresh to try again.";
        }
    }
}

async function loadFamilyWishlists(signal) {
    familyLists.replaceChildren();
    familyStatus.textContent = "Loading family wishlists…";

    try {
        const response = await fetch("/api/participants", {
            cache: "no-store",
            signal,
        });

        if (signal.aborted) return;
        if (response.status === 401) {
            await loadSession();
            return;
        }
        if (!response.ok) throw new Error("Could not load participants");

        const { participants } = await response.json();
        if (signal.aborted) return;

        if (participants.length === 0) {
            familyStatus.textContent = "No other family members have registered yet.";
            return;
        }

        familyStatus.textContent = "";

        await Promise.all(participants.map(async (participant) => {
            const group = document.createElement("section");
            const heading = document.createElement("h3");
            const message = document.createElement("p");

            heading.textContent = participant.username;
            message.textContent = "Loading wishes…";
            group.append(heading, message);
            familyLists.append(group);

            try {
                const response = await fetch(`/api/participants/${participant.id}/wishes`, {
                    cache: "no-store",
                    signal,
                });

                if (signal.aborted) return;
                if (response.status === 401) {
                    await loadSession();
                    return;
                }
                if (!response.ok) throw new Error("Could not load wishlist");

                const { wishes } = await response.json();
                if (signal.aborted) return;

                if (wishes.length === 0) {
                    message.textContent = "No wishes yet.";
                    return;
                }

                const list = document.createElement("ul");
                for (const wish of wishes) {
                    list.append(renderFamilyWish(wish, participant.id));
                }
                message.replaceWith(list);
            } catch {
                if (!signal.aborted) {
                    message.textContent = "Could not load this wishlist.";
                }
            }
        }));
    } catch {
        if (!signal.aborted) {
            familyStatus.textContent = "Could not load family wishlists. Please try again.";
        }
    }
}

function selectWishlistTab(tab) {
    const showMine = tab === myWishlistTab;

    myWishlistTab.setAttribute("aria-selected", String(showMine));
    familyWishesTab.setAttribute("aria-selected", String(!showMine));
    myWishlistTab.tabIndex = showMine ? 0 : -1;
    familyWishesTab.tabIndex = showMine ? -1 : 0;

    wishlist.hidden = !showMine;
    familySection.hidden = showMine;

    familyRequest?.abort();
    if (!showMine) {
        familyRequest = new AbortController();
        void loadFamilyWishlists(familyRequest.signal);
    }
}

myWishlistTab.addEventListener("click", () => selectWishlistTab(myWishlistTab));
familyWishesTab.addEventListener("click", () => selectWishlistTab(familyWishesTab));

wishlistTabs.addEventListener("keydown", (event) => {
    let tab;

    switch (event.key) {
        case "ArrowLeft":
        case "ArrowRight":
            tab = event.target === myWishlistTab ? familyWishesTab : myWishlistTab;
            break;
        case "Home":
            tab = myWishlistTab;
            break;
        case "End":
            tab = familyWishesTab;
            break;
        default:
            return;
    }

    event.preventDefault();
    tab.focus();
    selectWishlistTab(tab);
});

async function loadSession() {
    sessionView.abort();
    sessionView = new AbortController();
    const { signal } = sessionView;

    form.hidden = true;
    logoutButton.hidden = true;
    wishlist.hidden = true;
    familyRequest?.abort();
    wishlistTabs.hidden = true;
    familySection.hidden = true;
    familyLists.replaceChildren();
    familyStatus.textContent = "";
    wishList.replaceChildren();
    wishForm.reset();
    addWishButton.disabled = true;
    statusText.textContent = "Checking your session…";

    try {
        const response = await fetch("/api/me", { cache: "no-store", signal });

        if (response.status === 401) {
            statusText.textContent = "";
            form.hidden = false;
            return;
        }
        if (!response.ok) throw new Error("Session lookup failed");

        const participant = await response.json();
        if (signal.aborted) return;

        statusText.textContent = `Signed in as ${participant.username}.`;
        logoutButton.hidden = false;
        selectWishlistTab(myWishlistTab);
        wishlistTabs.hidden = false;
        await loadWishes(signal);
    } catch {
        if (!signal.aborted) {
            statusText.textContent = "Could not check your session. Refresh to try again.";
        }
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    button.disabled = true;
    statusText.textContent = "Signing in…";

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });

        if (!response.ok) {
            const result = await response.json();
            statusText.textContent = result.message;
            return;
        }

        form.reset();
        await loadSession();
    } catch {
        statusText.textContent = "Could not reach the server. Try again.";
    } finally {
        button.disabled = false;
    }
});

window.addEventListener("pageshow", loadSession);

logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) throw new Error("Logout failed");

        await loadSession();
    } catch {
        statusText.textContent = "Could not confirm sign-out. Please try again.";
    } finally {
        logoutButton.disabled = false;
    }
});

window.addEventListener("pageshow", loadSession);

wishForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (addWishButton.disabled) return;

    const fields = new FormData(wishForm);
    const photo = document.querySelector("#wish-photo").files[0];

    if (photo && photo.size === 0) {
        wishStatus.textContent = "The selected photo is empty.";
        return;
    }

    if (photo && photo.size > 5 * 1024 * 1024) {
        wishStatus.textContent = "Choose a photo of 5 MiB or less.";
        return;
    }

    const { signal } = sessionView;
    const payload = {
        description: fields.get("description"),
        link: fields.get("link"),
        comment: fields.get("comment"),
    };

    let savedWish = null;
    let message = "Wish added.";

    addWishButton.disabled = true;
    wishStatus.textContent = "Saving your wish…";

    try {
        const response = await fetch("/api/me/wishes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal,
        });

        if (response.status === 401) {
            await loadSession();
            return;
        }

        const result = await response.json();
        if (!response.ok) {
            wishStatus.textContent = result.message ?? "Could not save your wish.";
            return;
        }

        savedWish = result.wish;

        if (photo) {
            wishStatus.textContent = "Wish saved. Uploading your photo…";

            const upload = await fetch(`/api/me/wishes/${savedWish.id}/photo`, {
                method: "PUT",
                body: photo,
                signal,
            });

            if (upload.status === 401) {
                await loadSession();
                return;
            }

            if (upload.ok) {
                savedWish.has_photo = 1;
                message = "Wish and photo added.";
            } else {
                const problem = await upload.json().catch(() => null);
                message = `Wish saved. ${problem?.message ?? "Could not upload the photo."}`;
            }
        }
    } catch {
        if (signal.aborted) return;

        if (!savedWish) {
            wishStatus.textContent =
                "Could not confirm the save. Refresh to check your list before trying again.";
            return;
        }

        message = "Wish saved. Refresh to check whether the photo uploaded.";
    } finally {
        if (!signal.aborted) addWishButton.disabled = false;
    }

    if (signal.aborted) return;

    wishList.append(renderWish(savedWish));
    wishForm.reset();
    wishStatus.textContent = message;
});