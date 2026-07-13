// ShuntsDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ShuntsDlg.h"


// CShuntsDlg dialog

IMPLEMENT_DYNAMIC(CShuntsDlg, CDialog)
CShuntsDlg::CShuntsDlg(int nDevice, CWnd* pParent /*=NULL*/)
	: CDialog(CShuntsDlg::IDD, pParent)
	, m_nDevice(nDevice>0?nDevice:1)
	, m_szShunts(_T(""))
{
}

CShuntsDlg::~CShuntsDlg()
{
}

void CShuntsDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, 0, 200);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
	DDX_Text(pDX, IDC_CONTROLS, m_szShunts);
	DDV_MaxChars(pDX, m_szShunts, 16);
}


BEGIN_MESSAGE_MAP(CShuntsDlg, CDialog)
	ON_BN_CLICKED(IDC_SET, OnBnClickedSet)
END_MESSAGE_MAP()


// CShuntsDlg message handlers

BOOL CShuntsDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	m_spnDevice.SetRange(0, 200 );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}

void CShuntsDlg::OnBnClickedSet()
{
	UpdateData( true );
	EndDialog( 1 );
}

DWORD64 CShuntsDlg::GetShunts(void)
{
	int nLen = min( m_szShunts.GetLength(), 16 );
	DWORD64 dwResult = _tcstoul( m_szShunts.Left(8), NULL, 16 );
	if ( nLen > 8 )
	{
		dwResult <<= (nLen-8)*4;
		dwResult += _tcstoul( m_szShunts.Mid(8,8), NULL, 16 );
	}
	return dwResult;
}