// TestTcpIp.h : main header file for the PROJECT_NAME application
//

#pragma once

#ifndef __AFXWIN_H__
	#error include 'stdafx.h' before including this file for PCH
#endif

#include "resource.h"		// main symbols

#ifdef _DEBUG
#define new DEBUG_NEW
#endif

// CTestTcpIpApp:
// See TestTcpIp.cpp for the implementation of this class
//

class CTestTcpIpApp : public CWinApp
{
public:
	CTestTcpIpApp();

// Overrides
	public:
	virtual BOOL InitInstance();

// Implementation

	DECLARE_MESSAGE_MAP()
	virtual int ExitInstance();
};

extern CTestTcpIpApp theApp;