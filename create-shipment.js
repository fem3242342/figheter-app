/**
 * VERCEL SERVERLESS FUNCTION - ONE-TIME DEPLOYMENT
 * 
 * This is a serverless function for Vercel (free hosting)
 * 
 * SETUP (2 minutes, one-time):
 * 1. Go to https://vercel.com and sign up (free)
 * 2. Install Vercel CLI: npm i -g vercel
 * 3. In your project folder, run: vercel
 * 4. Follow prompts (just press enter for defaults)
 * 5. Copy the URL Vercel gives you
 * 6. Paste it in SINGLE_COPY_PASTE.html where it says API_URL
 * 
 * That's it! No server to manage, completely free.
 */

const axios = require('axios');
const nodemailer = require('nodemailer');

// ============================================
// CONFIGURATION - UPDATE THESE VALUES
// ============================================
const CONFIG = {
    // PostNord API
    POSTNORD_API_KEY: 'f8a86ee9e66285fa99da5d12b3b15568',
    POSTNORD_CUSTOMER_CODE: '0000000000',
    
    // YOUR ADDRESS
    RECIPIENT: {
        name: 'Refone',
        street: 'Segersminnnesvägen 1B',
        postalCode: '14140',
        city: 'Stuvsta',
        country: 'Sweden'
    },
    
    // Email Configuration
    SMTP: {
        host: 'smtp.gmail.com',
        port: 587,
        user: 'your-email@gmail.com',  // Update this
        pass: 'your-app-password',        // Update this (Gmail App Password)
        from: 'your-email@gmail.com'     // Update this
    }
};
// ============================================

// Email transporter
const emailTransporter = nodemailer.createTransport({
    host: CONFIG.SMTP.host,
    port: CONFIG.SMTP.port,
    secure: false,
    auth: {
        user: CONFIG.SMTP.user,
        pass: CONFIG.SMTP.pass
    }
});

async function createPostNordShipment(senderData) {
    const shipmentPayload = {
        customerNumber: CONFIG.POSTNORD_CUSTOMER_CODE,
        serviceCode: 'PRIVATE',
        sender: {
            name: senderData.senderName,
            streetAddress: senderData.senderStreet,
            postalCode: senderData.senderPostalCode,
            city: senderData.senderCity,
            countryCode: senderData.senderCountry === 'Sweden' ? 'SE' : senderData.senderCountry.substring(0, 2).toUpperCase(),
            contactPerson: senderData.senderName,
            phone: senderData.senderPhone,
            email: senderData.senderEmail
        },
        recipient: {
            name: CONFIG.RECIPIENT.name,
            streetAddress: CONFIG.RECIPIENT.street,
            postalCode: CONFIG.RECIPIENT.postalCode,
            city: CONFIG.RECIPIENT.city,
            countryCode: CONFIG.RECIPIENT.country === 'Sweden' ? 'SE' : CONFIG.RECIPIENT.country.substring(0, 2).toUpperCase()
        },
        items: [{
            itemId: '1',
            description: senderData.itemDescription || 'Phone',
            quantity: 1,
            weight: 500,
            value: 0
        }],
        additionalService: {
            notification: {
                email: senderData.senderEmail,
                sms: senderData.senderPhone
            }
        }
    };

    const response = await axios.post(
        'https://api2.postnord.com/rest/shipment/v5/shipments',
        shipmentPayload,
        {
            headers: {
                'Content-Type': 'application/json',
                'apikey': CONFIG.POSTNORD_API_KEY
            }
        }
    );

    return response.data;
}

async function getShipmentLabel(shipmentId) {
    const labelResponse = await axios.get(
        `https://api2.postnord.com/rest/shipment/v5/shipments/${shipmentId}/labels`,
        {
            headers: { 'apikey': CONFIG.POSTNORD_API_KEY },
            responseType: 'arraybuffer'
        }
    );

    let qrCode = null;
    try {
        const qrResponse = await axios.get(
            `https://api2.postnord.com/rest/shipment/v5/shipments/${shipmentId}/qrcode`,
            {
                headers: { 'apikey': CONFIG.POSTNORD_API_KEY },
                responseType: 'arraybuffer'
            }
        );
        qrCode = qrResponse.data;
    } catch (qrError) {
        console.log('QR code not available');
    }

    return { label: labelResponse.data, qrCode: qrCode };
}

async function sendShippingEmail(senderEmail, senderName, labelBuffer, qrCodeBuffer, shipmentId) {
    const mailOptions = {
        from: CONFIG.SMTP.from,
        to: senderEmail,
        subject: 'Your PostNord Shipping Label',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #ff6b35;">Your Shipping Label is Ready!</h2>
                <p>Hello ${senderName},</p>
                <p>Your PostNord shipping label has been created successfully.</p>
                <p><strong>Shipment ID:</strong> ${shipmentId}</p>
                <p>Please find your shipping label and QR code attached to this email.</p>
                <hr style="margin: 20px 0; border: none; border-top: 1px solid #eee;">
                <p style="color: #666; font-size: 12px;">
                    <strong>Recipient Address:</strong><br>
                    ${CONFIG.RECIPIENT.name}<br>
                    ${CONFIG.RECIPIENT.street}<br>
                    ${CONFIG.RECIPIENT.postalCode} ${CONFIG.RECIPIENT.city}<br>
                    ${CONFIG.RECIPIENT.country}
                </p>
            </div>
        `,
        attachments: [
            {
                filename: `shipping-label-${shipmentId}.pdf`,
                content: labelBuffer,
                contentType: 'application/pdf'
            }
        ]
    };

    if (qrCodeBuffer) {
        mailOptions.attachments.push({
            filename: `qr-code-${shipmentId}.png`,
            content: qrCodeBuffer,
            contentType: 'image/png'
        });
    }

    await emailTransporter.sendMail(mailOptions);
}

// Vercel serverless function handler
module.exports = async (req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const senderData = req.body;
        const requiredFields = ['senderName', 'senderEmail', 'senderPhone', 'senderStreet', 'senderPostalCode', 'senderCity', 'senderCountry'];
        
        for (const field of requiredFields) {
            if (!senderData[field]) {
                return res.status(400).json({ error: `Missing required field: ${field}` });
            }
        }

        const shipmentResult = await createPostNordShipment(senderData);
        const shipmentId = shipmentResult.shipmentId || shipmentResult.id || shipmentResult.shipment?.shipmentId;

        if (!shipmentId) {
            throw new Error('Shipment ID not found in response');
        }

        const { label, qrCode } = await getShipmentLabel(shipmentId);
        await sendShippingEmail(senderData.senderEmail, senderData.senderName, label, qrCode, shipmentId);

        return res.status(200).json({
            success: true,
            message: 'Shipment created successfully. Check your email for the shipping label.',
            shipmentId: shipmentId
        });
    } catch (error) {
        console.error('Error creating shipment:', error);
        return res.status(500).json({
            error: error.message || 'Failed to create shipment'
        });
    }
};
