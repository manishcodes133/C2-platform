#pragma once
#if (SSLEAY_VERSION_NUMBER >= 0x0907000L)
# include <openssl/conf.h>
#endif
#include <openssl\ssl.h>
#include <openssl\err.h>
#define DISP_PORT	850
#define MAX_IP_ADDR	4

typedef struct s_IP_FRAME_BUFF
{
	s_IP_FRAME_BUFF* pNext;
	int nLength;	// Message length
	BYTE* pMsg;		// Application message
} IP_FRAME_BUFF;

typedef enum e_CONNECT_STATE
{
	CONN_IDLE,
	CONN_CALLING,
	CONN_OK
} CONNECT_STATE;

// CNmSocket command target

class CNmSocket : public CAsyncSocket
{
public:
	CNmSocket(BOOL bTLS);
	virtual ~CNmSocket();
	BOOL Connect(LPCTSTR lpszHostAddress, UINT nHostPort);
private:
	// Client socket variables
	TCHAR m_szAddr[25];					// Socket address string 
	BYTE m_bHeader[4];					// Message header buffer (Signature + Message Length)
	int m_nHdrIndex;					// Index int header buffer to write at
	BYTE* m_pRxBuf;						// Pointer to Message receive buffer
	int m_nRxLength;					// Length of message expected
	int m_nRxIndex;						// Index into receive buffer to write at
	//BIO * bio;
	int m_nTLSEnable;
	SSL_CTX *ctx;
public:
	CONNECT_STATE m_eConnect;			// Connection state
	IP_FRAME_BUFF* m_pTxFrame;			// Queue of messages to send
	SSL *ssl;
	int m_nServer;
	void init_openssl_library(void);
	void CNmSocket::handleFailure();
	int CNmSocket::verify_callback(int preverify, X509_STORE_CTX* x509_ctx);
	void CNmSocket::configure_context(SSL_CTX *ctx);

public:
	virtual void OnConnect(int nErrorCode);
	virtual void OnReceive(int nErrorCode);
	virtual void OnSend(int nErrorCode);
	virtual void OnClose(int nErrorCode);
	void QueueFrame(int nLength, BYTE* pMsg);
};

extern void* g_pSocket;


