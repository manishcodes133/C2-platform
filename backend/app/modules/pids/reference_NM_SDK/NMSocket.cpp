// NmSocket.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "NmSocket.h"
#include <openssl/ssl.h>
#include <openssl/err.h>
//#include <openssl/applink.c>
#include <process.h>

CCriticalSection g_csSocket;

// CNmSocket

CNmSocket::CNmSocket(int nTLS)
: m_pTxFrame(NULL)
, m_nRxLength(0)
, m_pRxBuf(NULL)
, m_nHdrIndex(0)
{
	m_nTLSEnable = nTLS;
	_tcscpy_s( m_szAddr, _T("") );
	m_eConnect = CONN_IDLE;
	if (m_nTLSEnable) {
		SSL_load_error_strings();
		OpenSSL_add_all_algorithms();

		if (nTLS==1)
			ctx = SSL_CTX_new(TLSv1_2_client_method());
		else if(nTLS ==2)
			ctx = SSL_CTX_new(SSLv23_client_method());
		
		configure_context(ctx);
	}
	int len = 32;
	char b[32];
	void*  buf = b;


	//if (!SSL_CTX_load_verify_locations(ctx, NULL, "C:\\demo\\"))
		//printf("Verify Fail\n");

}


void CNmSocket::configure_context(SSL_CTX *ctx)
{
	SSL_CTX_set_ecdh_auto(ctx, 1);

	/* Set the key and cert */
	if (SSL_CTX_use_certificate_file(ctx, "c:\\Senstar\\Network Manager\\Certificates\\MyCertificate.pem", SSL_FILETYPE_PEM) <= 0) {
		ERR_print_errors_fp(stderr);
		exit(EXIT_FAILURE);
	}

	if (SSL_CTX_use_PrivateKey_file(ctx, "c:\\Senstar\\Network Manager\\Certificates\\MyKey.pem", SSL_FILETYPE_PEM) <= 0) {
		ERR_print_errors_fp(stderr);
		exit(EXIT_FAILURE);
	}
}

CNmSocket::~CNmSocket()
{
	IP_FRAME_BUFF*	pFrame;

	while ( pFrame = m_pTxFrame)
	{
		m_pTxFrame = pFrame->pNext;
		delete pFrame;
	}

	// release RX buffer
	if ( m_pRxBuf )
	{
		m_nRxLength = 0;
		delete m_pRxBuf;
		m_pRxBuf = NULL;
	}



}



int CNmSocket::verify_callback(int preverify, X509_STORE_CTX* x509_ctx)
{
	int depth = X509_STORE_CTX_get_error_depth(x509_ctx);
	int err = X509_STORE_CTX_get_error(x509_ctx);

	X509* cert = X509_STORE_CTX_get_current_cert(x509_ctx);
	X509_NAME* iname = cert ? X509_get_issuer_name(cert) : NULL;
	X509_NAME* sname = cert ? X509_get_subject_name(cert) : NULL;

	if (depth == 0) {
		/* If depth is 0, its the server's certificate. Print the SANs too */
		//print_san_name("Subject (san)", cert);
	}

	return preverify;
}
// CNmSocket member functions


BOOL CNmSocket::Connect(LPCTSTR lpszHostAddress, UINT nHostPort)
{
	m_eConnect = CONN_CALLING;
	BOOL ret = CAsyncSocket::Connect(lpszHostAddress, nHostPort);
	return ret;
}

void CNmSocket::OnConnect(int nErrorCode)
{
	CString szAddr;
	UINT	nPort;
	FD_SET readfds;
	FD_SET writefds;
	FD_SET exceptfds;

	FD_ZERO(&readfds);
	FD_ZERO(&writefds);
	FD_ZERO(&exceptfds);

	FD_SET(m_hSocket, &readfds);
	FD_SET(m_hSocket, &writefds);
	FD_SET(m_hSocket, &exceptfds);

	timeval timeout;
	timeout.tv_sec = 0;
	timeout.tv_usec = 500;
//	int n_SSLReturn;
	if ( GetPeerName( szAddr, nPort ) )
		_stprintf_s( m_szAddr, _T("%s-%d"), (LPCTSTR)szAddr, nPort );
	if ( nErrorCode == 0 )
	{
		if (m_nTLSEnable) {
			ssl = SSL_new(ctx);
			m_nServer = m_hSocket;
			SSL_set_fd(ssl, m_nServer);
			//n_SSLReturn = SSL_connect(ssl);
			int rconnect = SSL_get_error(ssl, SSL_connect(ssl));
			int err;
			while (rconnect == SSL_ERROR_WANT_READ || rconnect == SSL_ERROR_WANT_WRITE)
			{
				if (rconnect == SSL_ERROR_WANT_READ || rconnect == SSL_ERROR_WANT_WRITE) {
					err = select(0, &readfds, &writefds, &exceptfds, &timeout);
					int wsaerr = WSAGetLastError();
					// what happened?
					if (err == 1)
					{
						rconnect = SSL_get_error(ssl,SSL_connect(ssl));
					}
					if (err == 0)
					{
						rconnect = SSL_get_error(ssl, SSL_connect(ssl));
					}
					if (err == -1)
						break;
					

				}
			}
			if (rconnect != SSL_ERROR_NONE) {
				m_eConnect = CONN_IDLE;
				::PostMessage(theApp.m_pMainWnd->m_hWnd, WM_APP + 101, -1, NULL);
				return;
			}
		}
		m_eConnect = CONN_OK;
		::PostMessage( theApp.m_pMainWnd->m_hWnd, WM_APP+101, 1, NULL );
		//StatusOut( _T("OnConnect to %s"), m_szAddr );
		AsyncSelect( FD_READ| FD_CLOSE );
	}
	else
	{
		m_eConnect = CONN_IDLE;
		::PostMessage( theApp.m_pMainWnd->m_hWnd, WM_APP+101, -1, NULL );
		//StatusOut( _T("Connection to %s failed (Error %d)"), m_szAddr, nErrorCode );
        
		// clear arp table entry in case of MAC address replacement
		char szAddr[ 25 ];
		strcpy( szAddr, m_szAddr );
		_spawnlp( _P_DETACH, "arp", "arp", "-d", szAddr, NULL );
	}
}

void CNmSocket::OnReceive(int nErrorCode)
{
	int nCnt;

	// if receiving not already in progress
	if ( !m_nRxLength )
	{
		// Read in header (Signature + Message Length)
		if (m_nTLSEnable)
			nCnt = SSL_read(ssl, &m_bHeader[m_nHdrIndex], 4 - m_nHdrIndex);
		else
			nCnt = Receive( &m_bHeader[m_nHdrIndex], 4-m_nHdrIndex );
		
		if ( nCnt != SOCKET_ERROR )
		{
			m_nHdrIndex += nCnt;
			if ( m_nHdrIndex == 4 )
			{
				// if correct signature found
				if ( m_bHeader[0] == 0xE0 && m_bHeader[1] == '1' )
				{
					// Extract Message Length
					m_nRxLength = *(WORD*)&m_bHeader[2];
					m_pRxBuf = new BYTE[ m_nRxLength ];
					m_nRxIndex = 0;
					m_nHdrIndex = 0;
				}
				else
				{
					// Shift data received to search for Signature
					m_bHeader[0] = m_bHeader[1];
					m_bHeader[1] = m_bHeader[2];
					m_bHeader[2] = m_bHeader[3];
					--m_nHdrIndex;
				}
			}
			else
			{
				//StatusOut( _T("Incomplete Header %s(Rcvd %d)"), m_szAddr, m_nHdrIndex );
			}
		}
		else
		{
			//StatusOut( _T("Receive failed on %s(Error %d)"), m_szAddr, GetLastError() );
		}
	}
	if ( m_nRxLength )
	{
		if(m_nTLSEnable)
			nCnt = SSL_read(ssl, &m_pRxBuf[m_nRxIndex], m_nRxLength);
		else
			nCnt = Receive( &m_pRxBuf[m_nRxIndex], m_nRxLength );

		if ( nCnt != SOCKET_ERROR )
		{
			m_nRxLength -= nCnt;
			m_nRxIndex += nCnt;
			if ( m_nRxLength )
			{
				//StatusOut( _T("Receive not complete, %d bytes outstanding"), m_nRxLength );
			}
			else
			{
				// Post message to UCM
				::PostMessage( theApp.m_pMainWnd->m_hWnd, WM_APP+100, m_nRxIndex, (LPARAM)m_pRxBuf );
				//StatusOut( _T("Posted Message %d from %d"),
				//			pRxMsg[1], pRxMsg[0]);
				//if ( ((CUCMView*)theApp.pView)->m_bFactory && m_nRxIndex > 2)
				//	PacketOut(pRxMsg[2], m_nRxIndex-2);
				m_pRxBuf = NULL;
			}
		}
		else
		{
			//StatusOut( _T("Receive failed on %s(Error %d)"), m_szAddr, GetLastError() );
		}
	}

}

void CNmSocket::OnSend(int nErrorCode)
{
	IP_FRAME_BUFF* pFrame = m_pTxFrame;

	// if no message to send, disable send notification
	if ( pFrame == NULL )
	{
		AsyncSelect( FD_READ|FD_CLOSE );
		return;
	}
	int nCnt;
	if (m_nTLSEnable)
		 nCnt = SSL_write(ssl, pFrame->pMsg, pFrame->nLength);
	else
		 nCnt = Send( pFrame->pMsg, pFrame->nLength );
	
	if ( nCnt != pFrame->nLength )
	{
		//StatusOut( _T("Send failed to %s, sent %d/%d (Error %d)"),
		int x = 23; x++;
						//m_szAddr, nCnt, pFrame->nLength, GetLastError() );
	}
	else
	{
		//StatusOut( _T("Sent Message %d for %d"),
		//			pFrame->pMsg[5], pFrame->pMsg[4]);
		//if ( ((CUCMView*)theApp.pView)->m_bFactory  && pFrame->nLength > 3)
		//	PacketOut(&pFrame->pMsg[3], pFrame->nLength-3);
	}

	// ** Critical Section - dequeue message
	g_csSocket.Lock();
	m_pTxFrame = pFrame->pNext;
	delete (void*)pFrame->pMsg;
	delete (void*)pFrame;
	g_csSocket.Unlock();
	// ** End Critical Section 

	// if no more messages to send, disable send notification
	if ( m_pTxFrame == NULL )
		AsyncSelect( FD_READ|FD_CLOSE );
	else
		AsyncSelect( FD_WRITE|FD_READ|FD_CLOSE );
}

void CNmSocket::OnClose(int nErrorCode)
{
	m_eConnect = CONN_IDLE;
	::PostMessage( theApp.m_pMainWnd->m_hWnd, WM_APP+101, 0, NULL );
	//StatusOut( _T("Connection from %s closed"), m_szAddr );

	CAsyncSocket::OnClose(nErrorCode);
}

void CNmSocket::QueueFrame(int nLength, BYTE* pMsg)
{
	// Build message frame
	IP_FRAME_BUFF* pIpFrame = new IP_FRAME_BUFF;
	memset( pIpFrame, 0, sizeof IP_FRAME_BUFF );
	if ( pIpFrame )
	{
		pIpFrame->pMsg = new BYTE[nLength+4];
		if ( pIpFrame->pMsg )
		{
			pIpFrame->nLength = nLength+4;
			pIpFrame->pMsg[0] = 0xE0;
			pIpFrame->pMsg[1] = '1';
			*(WORD*)&pIpFrame->pMsg[2] = nLength;
			memcpy( &pIpFrame->pMsg[4], pMsg, nLength );
		}
		else
		{
			delete pIpFrame;
			return;
		}
	}
	else
		return;

	// Queue message for NM
	// ** Critical Section - enqueue message
	g_csSocket.Lock();
	IP_FRAME_BUFF* pFrame = m_pTxFrame;
	if ( pFrame )
	{
		while ( pFrame->pNext != NULL )
			pFrame = pFrame->pNext;
		pFrame->pNext = pIpFrame;
	}
	else
		m_pTxFrame = pIpFrame;
	g_csSocket.Unlock();
	// ** End Critical Section 

	delete (void*)pMsg;

	AsyncSelect( FD_WRITE|FD_READ|FD_CLOSE );
}
