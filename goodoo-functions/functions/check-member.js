const admin = require('firebase-admin');

// Initialize Firebase Admin (assuming default credentials or emulators are set up, 
// but in this environment we typically use init functions if available, or just admin.initializeApp)
if (admin.apps.length === 0) {
    admin.initializeApp();
}

const db = admin.firestore();

async function checkMember() {
    const projectId = 'TDzgZj7Y0hsKZCHSipxq';
    const userId = 'oqcIKb8aGYdoHYiEXhc66P12WHp2';

    console.log(`Checking project ${projectId} for member ${userId}...`);

    const memberRef = db.collection('Projects').doc(projectId).collection('Members').doc(userId);
    const doc = await memberRef.get();

    if (doc.exists) {
        console.log('Member Document Found:');
        console.log(JSON.stringify(doc.data(), null, 2));
    } else {
        console.log('Member Document NOT Found!');
    }

    // Also check Project members array
    const projectRef = db.collection('Projects').doc(projectId);
    const projectDoc = await projectRef.get();
    if (projectDoc.exists) {
        console.log('Project Members Array:', projectDoc.data().members);
        if (projectDoc.data().members.includes(userId)) {
            console.log('User IS in project.members array.');
        } else {
            console.log('User is NOT in project.members array.');
        }
    } else {
        console.log('Project NOT found.');
    }
}

checkMember().catch(console.error);
