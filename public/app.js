import { setMessage, t } from "./i18n.js";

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
const wishDescription = document.querySelector("#wish-description");
const wishLink = document.querySelector("#wish-link");
const wishComment = document.querySelector("#wish-comment");
const wishPhoto = document.querySelector("#wish-photo");
const maxWishPhotoBytes = 5 * 1024 * 1024;
const wishPhotoHelp = document.querySelector("#wish-photo-help");
const removePhotoOption = document.querySelector("#remove-photo-option");
const removeWishPhoto = document.querySelector("#remove-wish-photo");
const cancelWishEdit = document.querySelector("#cancel-wish-edit");

let editingWishId = null;
let familyRequest = null;
let sessionView = new AbortController();

const openAddWish = document.querySelector("#open-add-wish");
const editorDialog = document.querySelector("#wish-editor-dialog");
const editorTitle = document.querySelector("#wish-editor-title");
const editorFeedback = document.querySelector("#wish-editor-feedback");
const pageFeedback = document.querySelector("#wish-page-feedback");

const deleteDialog = document.querySelector("#delete-wish-dialog");
const deleteDescription = document.querySelector("#delete-wish-description");
const confirmDelete = document.querySelector("#confirm-delete-wish");

const photoDialog = document.querySelector("#wish-photo-dialog");
const enlargedPhoto = document.querySelector("#enlarged-wish-photo");

const myWishlistNote = document.querySelector("#my-wishlist-note");
const openNoteEditor = document.querySelector("#open-note-editor");
const noteDialog = document.querySelector("#note-dialog");
const noteForm = document.querySelector("#note-form");
const noteInput = document.querySelector("#note-input");
const noteStatus = document.querySelector("#note-status");
const cancelNote = document.querySelector("#cancel-note");

let pendingDeletion = null;

function showMyWishlistNote(note) {
    myWishlistNote.textContent = note ?? "";
    myWishlistNote.hidden = !note;
    setMessage(openNoteEditor, note ? "note.edit" : "note.add");
}

openNoteEditor.addEventListener("click", () => {
    noteInput.value = myWishlistNote.textContent;
    setMessage(noteStatus, null);
    noteDialog.showModal();
    noteInput.focus();
});

cancelNote.addEventListener("click", () => noteDialog.close());

noteDialog.addEventListener("cancel", (event) => {
    if (noteForm.inert) event.preventDefault();
});

noteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (noteForm.inert) return;

    const { signal } = sessionView;
    noteForm.inert = true;
    setMessage(noteStatus, "note.saving");

    try {
        const response = await fetch("/api/me/wishlist-note", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: noteInput.value }),
            signal,
        });

        if (signal.aborted) return;
        if (response.status === 401) {
            await loadSession();
            return;
        }
        if (!response.ok) throw new Error("Wishlist note save failed");

        const result = await response.json();
        if (signal.aborted) return;

        showMyWishlistNote(result.wishlist_note);
        noteDialog.close();
    } catch {
        if (!signal.aborted) setMessage(noteStatus, "note.failed");
    } finally {
        if (!signal.aborted) noteForm.inert = false;
    }
});

wishPhotoHelp.setAttribute("aria-live", "polite");

function validateWishPhoto() {
    const file = wishPhoto.files[0];
    let key = "photo.help";
    let values = {};

    if (file && file.size > maxWishPhotoBytes) {
        key = "photo.large";
        values = { size: (file.size / (1024 * 1024)).toLocaleString(document.documentElement.lang, {
                maximumFractionDigits: 2,
            }) };
    } else if (file && file.size === 0) {
        key = "photo.empty";
    }

    const valid = key === "photo.help";
    wishPhoto.setCustomValidity(valid ? "" : t(key, values));
    wishPhoto.setAttribute("aria-invalid", String(!valid));
    setMessage(wishPhotoHelp, key, values);
    return valid;
}

document.addEventListener("santa:language", validateWishPhoto);
wishPhoto.addEventListener("change", validateWishPhoto);

wishForm.addEventListener("reset", () => {
    wishPhoto.setCustomValidity("");
    wishPhoto.removeAttribute("aria-invalid");
    setMessage(wishPhotoHelp, "photo.help");
});

function openWishEditor(wish = null) {
    if (addWishButton.disabled) return;

    resetWishEditor();
    setMessage(wishStatus, null);
    editorFeedback.append(wishStatus);
    setMessage(editorTitle, wish ? "wish.edit" : "wish.addTitle");
    editorDialog.showModal();

    if (wish) startWishEdit(wish);
    cancelWishEdit.hidden = false;
    setMessage(cancelWishEdit, "common.cancel");
    wishDescription.focus();
}

function closeWishEditor() {
    editorDialog.close();
    pageFeedback.append(wishStatus);
    resetWishEditor();
}

openAddWish.addEventListener("click", () => openWishEditor());

function cancelEditor() {
    if (wishForm.inert) return;
    setMessage(wishStatus, null);
    closeWishEditor();
}

editorDialog.querySelector("[data-dismiss]").addEventListener("click", cancelEditor);

editorDialog.addEventListener("cancel", (event) => {
    if (event.target !== editorDialog) return;

    event.preventDefault();
    cancelEditor();
});

cancelWishEdit.addEventListener("click", cancelEditor);

function renderWish(wish) {
    const item = renderWishDetails(wish);
    item.dataset.wishId = String(wish.id);

    if (wish.has_photo) {
        item.append(makeWishPhotoButton(wish, `/api/me/wishes/${wish.id}/photo`));
    }

    const edit = document.createElement("button");
    edit.dataset.edit = "";
    edit.type = "button";
    setMessage(edit, "wish.edit");
    edit.addEventListener("click", () => openWishEditor(wish));

    const remove = document.createElement("button");
    remove.type = "button";
    setMessage(remove, "wish.delete");
    remove.addEventListener("click", () => {
        if (addWishButton.disabled) return;

        pendingDeletion = { wish, item };
        setMessage(deleteDescription, "wish.deletePrompt", { description: wish.description });
        deleteDialog.showModal();
    });

    const controls = document.createElement("p");
    controls.append(edit, " ", remove);
    item.append(controls);
    return item;
}

async function deleteWish(wish, item) {
    if (addWishButton.disabled) return;

    const { signal } = sessionView;
    addWishButton.disabled = true;
    wishForm.inert = true;

    try {
        const response = await fetch(`/api/me/wishes/${wish.id}`, {
            method: "DELETE",
            signal,
        });

        if (signal.aborted) return;
        if (response.status === 401) {
            await loadSession();
            return;
        }

        // A 404 also means the wish is already gone, e.g. from another tab.
        if (!response.ok && response.status !== 404) {
            setMessage(wishStatus, "wish.deleteFailed");
            return;
        }

        if (editingWishId === wish.id) resetWishEditor();
        item.remove();
        setMessage(wishStatus, wishList.children.length ? "wish.deleted" : "wish.empty");
    } catch {
        if (!signal.aborted) {
            setMessage(wishStatus, "wish.deleteUnconfirmed");
        }
    } finally {
        if (!signal.aborted) {
            addWishButton.disabled = false;
            wishForm.inert = false;
        }
    }
}

function renderWishDetails(wish) {
    const item = document.createElement("li");

    const title = document.createElement("strong");
    title.textContent = wish.description;
    item.append(title);

    if (wish.link) {
        const link = document.createElement("a");
        link.href = wish.link;
        setMessage(link, "wish.viewGift");
        item.append(" · ", link);
    }

    if (wish.comment) {
        const comment = document.createElement("p");
        comment.textContent = wish.comment;
        item.append(comment);
    }

    return item;
}

function renderFamilyWish(wish, participantId) {
    const item = renderWishDetails(wish);

    if (wish.has_photo) {
        item.append(makeWishPhotoButton(
            wish,
            `/api/participants/${participantId}/wishes/${wish.id}/photo`
        ));
    }

    return item;
}

async function loadWishes(signal) {
    setMessage(wishStatus, "wish.loading");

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
        setMessage(wishStatus, wishes.length ? null : "wish.empty");
        addWishButton.disabled = false;
    } catch {
        if (!signal.aborted) {
            setMessage(wishStatus, "wish.loadFailed");
        }
    }
}

async function loadFamilyWishlists(signal) {
    familyLists.replaceChildren();
    setMessage(familyStatus, "family.loading");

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
            setMessage(familyStatus, "family.empty");
            return;
        }

        setMessage(familyStatus, null);

        await Promise.all(participants.map(async (participant) => {
            const group = document.createElement("section");
            const heading = document.createElement("h3");
            const message = document.createElement("p");

            heading.textContent = participant.username;
            setMessage(message, "family.loadingWishes");
            group.append(heading);

            if (participant.wishlist_note) {
                const note = document.createElement("p");
                note.className = "wishlist-note";
                note.textContent = participant.wishlist_note;
                group.append(note);
            }

            group.append(message);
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
                    setMessage(message, "family.noWishes");
                    return;
                }

                const list = document.createElement("ul");
                for (const wish of wishes) {
                    list.append(renderFamilyWish(wish, participant.id));
                }
                message.replaceWith(list);
            } catch {
                if (!signal.aborted) {
                    setMessage(message, "family.memberFailed");
                }
            }
        }));
    } catch {
        if (!signal.aborted) {
            setMessage(familyStatus, "family.failed");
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

function resetWishEditor() {
    editingWishId = null;
    wishForm.reset();
    removePhotoOption.hidden = true;
    cancelWishEdit.hidden = true;
    setMessage(addWishButton, "wish.add");
}

function startWishEdit(wish) {
    if (addWishButton.disabled) return;

    resetWishEditor();
    editingWishId = wish.id;

    wishDescription.value = wish.description;
    wishLink.value = wish.link ?? "";
    wishComment.value = wish.comment ?? "";

    removePhotoOption.hidden = !wish.has_photo;
    cancelWishEdit.hidden = false;
    setMessage(addWishButton, "wish.saveChanges");
    setMessage(wishStatus, "wish.editing", { description: wish.description });
    wishDescription.focus();
}

wishPhoto.addEventListener("change", () => {
    if (wishPhoto.files.length) removeWishPhoto.checked = false;
});

removeWishPhoto.addEventListener("change", () => {
    if (removeWishPhoto.checked) {
        wishPhoto.value = "";
        validateWishPhoto();
    }
});

async function loadSession() {
    if (editorDialog.open) closeWishEditor();
    if (deleteDialog.open) deleteDialog.close();
    if (photoDialog.open) photoDialog.close();
    if (noteDialog.open) noteDialog.close();
    noteForm.inert = false;
    showMyWishlistNote(null);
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
    setMessage(familyStatus, null);
    wishList.replaceChildren();
    resetWishEditor();
    wishForm.inert = false;
    addWishButton.disabled = true;
    setMessage(statusText, "session.checking");

    try {
        const response = await fetch("/api/me", { cache: "no-store", signal });

        if (response.status === 401) {
            setMessage(statusText, null);
            form.hidden = false;
            return;
        }
        if (!response.ok) throw new Error("Session lookup failed");

        const participant = await response.json();
        if (signal.aborted) return;
        showMyWishlistNote(participant.wishlist_note);

        setMessage(statusText, "session.signedInAs", { username: participant.username });
        logoutButton.hidden = false;
        selectWishlistTab(myWishlistTab);
        wishlistTabs.hidden = false;
        await loadWishes(signal);
    } catch {
        if (!signal.aborted) {
            setMessage(statusText, "session.checkFailed");
        }
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    button.disabled = true;
    setMessage(statusText, "login.signingIn");

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });

        if (!response.ok) {
            const errors = { 400: "login.invalidInput", 401: "login.invalidCredentials", 429: "login.rateLimited" };
            setMessage(statusText, errors[response.status] ?? "login.failed");
            return;
        }

        form.reset();
        await loadSession();
    } catch {
        setMessage(statusText, "login.networkError");
    } finally {
        button.disabled = false;
    }
});


logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) throw new Error("Logout failed");

        await loadSession();
    } catch {
        setMessage(statusText, "session.signOutFailed");
    } finally {
        logoutButton.disabled = false;
    }
});

window.addEventListener("pageshow", loadSession);

wishForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (addWishButton.disabled) return;

    const id = editingWishId;
    const photo = wishPhoto.files[0];

    if (!validateWishPhoto()) {
        wishPhoto.reportValidity();
        return;
    }
    const payload = {
        description: wishDescription.value,
        link: wishLink.value,
        comment: wishComment.value,
        removePhoto: id !== null && removeWishPhoto.checked,
    };

    const { signal } = sessionView;
    let savedWish = null;
    let messageKey = id === null ? "wish.added" : "wish.saved";

    addWishButton.disabled = true;
    wishForm.inert = true;
    setMessage(wishStatus, "wish.saving");

    try {
        const url = id === null ? "/api/me/wishes" : `/api/me/wishes/${id}`;
        const response = await fetch(url, {
            method: id === null ? "POST" : "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal,
        });

        if (signal.aborted) return;
        if (response.status === 401) {
            await loadSession();
            return;
        }

        const result = await response.json();
        if (!response.ok) {
            setMessage(wishStatus, "wish.saveFailed");
            return;
        }
        savedWish = result.wish;

        if (photo) {
            setMessage(wishStatus, "photo.uploading");

            const upload = await fetch(`/api/me/wishes/${savedWish.id}/photo`, {
                method: "PUT",
                body: photo,
                signal,
            });

            if (signal.aborted) return;
            if (upload.status === 401) {
                await loadSession();
                return;
            }

            if (upload.ok) {
                savedWish.has_photo = 1;
            } else {
                const errors = { 413: "photo.rejectedSize", 415: "photo.unsupported" };
                messageKey = errors[upload.status] ?? "photo.failed";
            }
        }
    } catch {
        if (signal.aborted) return;

        if (!savedWish) {
            setMessage(wishStatus, "wish.saveUnconfirmed");
            return;
        }

        messageKey = "photo.unconfirmed";
    } finally {
        if (!signal.aborted) {
            addWishButton.disabled = false;
            wishForm.inert = false;
        }
    }

    if (signal.aborted) return;

    const rendered = renderWish(savedWish);
    const previous = wishList.querySelector(`[data-wish-id="${savedWish.id}"]`);

    if (previous) previous.replaceWith(rendered);
    else wishList.append(rendered);

    closeWishEditor();
    setMessage(wishStatus, messageKey);
    rendered.querySelector("button[data-edit]")?.focus();
});

deleteDialog.querySelector("[data-dismiss]").addEventListener("click", () => {
    deleteDialog.close();
});

deleteDialog.addEventListener("close", () => {
    pendingDeletion = null;
});

confirmDelete.addEventListener("click", async () => {
    const target = pendingDeletion;
    if (!target) return;

    pendingDeletion = null;
    deleteDialog.close();

    await deleteWish(target.wish, target.item);

    if (!target.item.isConnected && !wishlist.hidden) {
        openAddWish.focus();
    }
});

function makeWishPhotoButton(wish, photoUrl) {
    const image = document.createElement("img");
    image.src = photoUrl;
    image.alt = `Photo of ${wish.description}`;
    image.loading = "lazy";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "wish-photo-button";
    trigger.setAttribute("aria-label", `Enlarge photo of ${wish.description}`);
    trigger.append(image);

    trigger.addEventListener("click", () => {
        enlargedPhoto.src = image.currentSrc || image.src;
        enlargedPhoto.alt = image.alt;
        photoDialog.showModal();
    });

    return trigger;
}

photoDialog.querySelector("[data-dismiss]").addEventListener("click", () => {
    photoDialog.close();
});

photoDialog.addEventListener("close", () => {
    enlargedPhoto.removeAttribute("src");
    enlargedPhoto.alt = "";
});
