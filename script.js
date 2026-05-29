const videoGrid = document.getElementById('video-grid');
const toggleMicBtn = document.getElementById('toggle-mic');
const shareScreenBtn = document.getElementById('share-screen');
const statusText = document.getElementById('status');
const inviteContainer = document.getElementById('invite-container');
const inviteLinkInput = document.getElementById('invite-link');
const copyBtn = document.getElementById('copy-btn');

let myStream;
let myScreenStream;
let isMuted = false;
const peers = {}; // Stocker les connexions actives

// Initialisation de PeerJS
const peer = new Peer({
    config: {
        'iceServers': [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    }
});

// Récupérer le micro au démarrage
navigator.mediaDevices.getUserMedia({ video: false, audio: true }).then(stream => {
    myStream = stream;
    
    // Si tu voulais t'entendre (pas recommandé pour éviter l'écho), tu l'ajouterais ici.
    // Pour l'instant on garde juste le flux prêt à être envoyé.
}).catch(err => {
    console.error("Erreur d'accès au micro:", err);
    alert("Impossible d'accéder au micro. Vérifie tes permissions.");
});

peer.on('open', id => {
    const urlParams = new URLSearchParams(window.location.search);
    const roomHostId = urlParams.get('room');

    if (roomHostId) {
        // Mode: Invité (rejoint une room)
        statusText.innerText = "Connecté ! Rejoins tes amis...";
        joinRoom(roomHostId);
    } else {
        // Mode: Hôte (crée la room)
        statusText.innerText = "Room créée !";
        inviteContainer.style.display = "block";
        const link = `${window.location.origin}${window.location.pathname}?room=${id}`;
        inviteLinkInput.value = link;
    }
});

// Quand quelqu'un nous appelle
peer.on('call', call => {
    // On répond en envoyant notre propre flux audio (ou écran si actif)
    const streamToSend = myScreenStream || myStream;
    call.answer(streamToSend); 
    
    const video = document.createElement('video');
    video.autoplay = true;
    
    call.on('stream', userVideoStream => {
        addVideoStream(video, userVideoStream);
    });

    call.on('close', () => {
        video.remove();
    });

    peers[call.peer] = call;
});

// Fonction pour rejoindre l'hôte
function joinRoom(hostId) {
    // Attendre que notre stream soit prêt avant d'appeler
    const checkStream = setInterval(() => {
        if (myStream) {
            clearInterval(checkStream);
            const call = peer.call(hostId, myStream);
            const video = document.createElement('video');
            video.autoplay = true;

            call.on('stream', userVideoStream => {
                addVideoStream(video, userVideoStream);
            });

            call.on('close', () => {
                video.remove();
            });

            peers[hostId] = call;
        }
    }, 100);
}

// Ajouter la vidéo au DOM
function addVideoStream(video, stream) {
    video.srcObject = stream;
    video.addEventListener('loadedmetadata', () => {
        video.play();
    });
    // On vérifie si la vidéo n'est pas déjà dans la grille pour éviter les doublons
    let isAlreadyInGrid = false;
    document.querySelectorAll('video').forEach(v => {
        if (v.srcObject === stream) isAlreadyInGrid = true;
    });
    if (!isAlreadyInGrid) {
        videoGrid.append(video);
    }
}

// Bouton Micro
toggleMicBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    myStream.getAudioTracks()[0].enabled = !isMuted;
    if (isMuted) {
        toggleMicBtn.innerText = "Activer Micro";
        toggleMicBtn.classList.add('muted');
    } else {
        toggleMicBtn.innerText = "Désactiver Micro";
        toggleMicBtn.classList.remove('muted');
    }
});

// Bouton Partage d'écran
shareScreenBtn.addEventListener('click', async () => {
    try {
        if (!myScreenStream) {
            myScreenStream = await navigator.mediaDevices.getDisplayMedia({
                video: { cursor: "always" },
                audio: true // Capture l'audio du PC si l'utilisateur coche la case
            });

            // Remplacer la piste vidéo dans toutes les connexions actives
            const videoTrack = myScreenStream.getVideoTracks()[0];
            
            for (let peerId in peers) {
                const sender = peers[peerId].peerConnection.getSenders().find(s => s.track.kind === 'video' || s.track.kind === 'audio');
                if (sender) {
                    peers[peerId].peerConnection.addTrack(videoTrack, myScreenStream);
                }
            }

            // Afficher son propre écran en local
            const localVideo = document.createElement('video');
            localVideo.muted = true; // Ne pas s'entendre soi-même
            localVideo.id = "local-screen";
            addVideoStream(localVideo, myScreenStream);
            
            shareScreenBtn.innerText = "Arrêter le partage";
            shareScreenBtn.classList.add('muted');

            // Si l'utilisateur arrête le partage via l'interface du navigateur
            videoTrack.onended = stopScreenShare;
        } else {
            stopScreenShare();
        }
    } catch (err) {
        console.error("Erreur de partage d'écran:", err);
    }
});

function stopScreenShare() {
    if (myScreenStream) {
        myScreenStream.getTracks().forEach(track => track.stop());
        myScreenStream = null;
        
        // Retirer la vidéo locale
        const localVideo = document.getElementById('local-screen');
        if (localVideo) localVideo.remove();

        shareScreenBtn.innerText = "Partager l'écran";
        shareScreenBtn.classList.remove('muted');

        // Renégocier les flux pour revenir uniquement à l'audio (optionnel, selon la robustesse voulue)
        alert("Partage d'écran terminé. Les autres utilisateurs continueront de t'entendre.");
    }
}

// Copier le lien
copyBtn.addEventListener('click', () => {
    inviteLinkInput.select();
    document.execCommand('copy');
    copyBtn.innerText = "Copié !";
    setTimeout(() => { copyBtn.innerText = "Copier"; }, 2000);
});