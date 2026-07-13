// ControlsDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ControlsDlg.h"
#include ".\controlsdlg.h"


// CControlsDlg dialog

IMPLEMENT_DYNAMIC(CControlsDlg, CDialog)
CControlsDlg::CControlsDlg(int nDevice, CWnd* pParent /*=NULL*/)
	: CDialog(CControlsDlg::IDD, pParent)
	, m_nDevice(nDevice>0?nDevice:1)
	, m_szControls(_T(""))
{
}

CControlsDlg::~CControlsDlg()
{
}

void CControlsDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, 0, 200);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
	DDX_Text(pDX, IDC_CONTROLS, m_szControls);
	DDV_MaxChars(pDX, m_szControls, 16);
}


BEGIN_MESSAGE_MAP(CControlsDlg, CDialog)
	ON_BN_CLICKED(IDC_SET, OnBnClickedSet)
END_MESSAGE_MAP()


// CControlsDlg message handlers

BOOL CControlsDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	m_spnDevice.SetRange(0, 200 );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}

void CControlsDlg::OnBnClickedSet()
{
	UpdateData( true );
	EndDialog( 1 );
}

BYTE* CControlsDlg::GetControls(int& nPnts)
{
	nPnts = m_szControls.GetLength() * 4;
	if ( nPnts )
	{
		BYTE* pState = new BYTE[ (nPnts+7)/8 ];
		for ( int i = 0; i < (nPnts+7)/8; ++i )
		{
			pState[i] = (BYTE)_tcstoul( m_szControls.Right(2), NULL, 16 );
			int nLen = m_szControls.GetLength();
			if ( nLen > 2 )
				m_szControls = m_szControls.Left(m_szControls.GetLength()-2);
		}
		return pState;
	}
	else
		return NULL;
}
