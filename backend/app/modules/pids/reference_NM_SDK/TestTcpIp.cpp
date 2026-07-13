// TestTcpIp.cpp : Defines the class behaviors for the application.
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "NMSocket.h"
#include "TestTcpIpDlg.h"
#include ".\TestTcpIp.h"
#ifdef _DEBUG
#define new DEBUG_NEW
#endif


// CTestTcpIpApp

BEGIN_MESSAGE_MAP(CTestTcpIpApp, CWinApp)
	ON_COMMAND(ID_HELP, CWinApp::OnHelp)
END_MESSAGE_MAP()


// CTestTcpIpApp construction

CTestTcpIpApp::CTestTcpIpApp()
{
	// TODO: add construction code here,
	// Place all significant initialization in InitInstance
}


// The one and only CTestTcpIpApp object

CTestTcpIpApp theApp;


// CTestTcpIpApp initialization

BOOL CTestTcpIpApp::InitInstance()
{
	// InitCommonControls() is required on Windows XP if an application
	// manifest specifies use of ComCtl32.dll version 6 or later to enable
	// visual styles.  Otherwise, any window creation will fail.
	InitCommonControls();

	CWinApp::InitInstance();
	//CUsesOpenSSL usesSSL(true);
	// Standard initialization
	// If you are not using these features and wish to reduce the size
	// of your final executable, you should remove from the following
	// the specific initialization routines you do not need
	// Change the registry key under which our settings are stored
	// TODO: You should modify this string to be something appropriate
	// such as the name of your company or organization
	SetRegistryKey(
#ifdef OEM3
			_T("Optellios\\Network Manager")
#elif OEM4
			_T("Betafence\\Network Manager")
#else
			_T("Senstar\\Network Manager")
#endif
		);

	if ( !AfxSocketInit() )
	{
		AfxMessageBox( _T("Windows sockets initialization failed.") );
		return FALSE;
	}
	CTestTcpIpDlg dlg;
	m_pMainWnd = &dlg;
	INT_PTR nResponse = dlg.DoModal();
	if (nResponse == IDOK)
	{
		// TODO: Place code here to handle when the dialog is
		//  dismissed with OK
	}
	else if (nResponse == IDCANCEL)
	{
		// TODO: Place code here to handle when the dialog is
		//  dismissed with Cancel
	}

	// Since the dialog has been closed, return FALSE so that we exit the
	//  application, rather than start the application's message pump.
	return FALSE;
}

int CTestTcpIpApp::ExitInstance()
{
	// TODO: Add your specialized code here and/or call the base class

	return CWinApp::ExitInstance();
}
