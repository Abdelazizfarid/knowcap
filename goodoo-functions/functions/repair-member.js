const admin = require('firebase-admin');

if (admin.apps.length === 0) {
    admin.initializeApp();
}

const db = admin.firestore();

async function repairMember() {
    const projectId = 'TDzgZj7Y0hsKZCHSipxq';
    const userId = 'oqcIKb8aGYdoHYiEXhc66P12WHp2'; // User ID from the log in screenshot regarding abdelaziz

    console.log(`Repairing member ${userId} in project ${projectId}...`);

    const memberRef = db.collection('Projects').doc(projectId).collection('Members').doc(userId);

    try {
        await memberRef.update({
            deleted: admin.firestore.FieldValue.delete(),
            deletedAt: admin.firestore.FieldValue.delete(),
            deletedBy: admin.firestore.FieldValue.delete()
        });
        console.log('Successfully removed deleted flags.');
    } catch (error) {
        console.error('Error updating document:', error);
    }
}

repairMember().catch(console.error);
